use super::*;
use reqwest::Url;
use std::time::Duration;
use tokio::sync::oneshot;

pub(super) const MAP_LIMIT: u64 = 2 * 1024 * 1024;
#[derive(Default)]
pub struct MapDownloads(Mutex<HashMap<String, Option<oneshot::Sender<()>>>>);

fn map_url(raw: &str) -> Result<(Url, String), String> {
    if raw.len() > 2048 || raw.chars().any(char::is_control) {
        return Err("地图 URL 不合法或过长。".into());
    }
    let mut url = Url::parse(raw).map_err(|_| "请输入完整的 HTTPS 地图 URL。")?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port_or_known_default() != Some(443)
    {
        return Err("地图下载只接受不含账号凭据、使用默认端口的 HTTPS URL。".into());
    }
    let host = url
        .domain()
        .filter(|domain| domain.contains('.') && !domain.ends_with('.'))
        .ok_or("地图下载需要公开域名，不能使用裸 IP 或本机名称。")?
        .to_owned();
    url.set_fragment(None);
    Ok((url, host))
}

async fn download(raw: &str) -> Result<Vec<u8>, String> {
    let (url, host) = map_url(raw)?;
    let client = super::public_https::public_https_client(&host).await?;
    let mut response = client
        .get(url)
        .header(
            "Accept",
            "application/geo+json, application/json, text/plain",
        )
        .send()
        .await
        .map_err(|_| "地图下载失败：连接或 HTTPS 证书校验未通过。")?;
    if response.status().is_redirection() {
        return Err("不跟随重定向。请核对最终来源后重新确认下载。".into());
    }
    if !response.status().is_success() {
        return Err(format!(
            "地图来源返回 HTTP {}。",
            response.status().as_u16()
        ));
    }
    if response
        .content_length()
        .is_some_and(|size| size > MAP_LIMIT)
    {
        return Err("地图文件超过 2 MiB。".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "地图下载中断。")? {
        if (bytes.len() + chunk.len()) as u64 > MAP_LIMIT {
            return Err("地图文件超过 2 MiB。".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    validate_envelope(&bytes)?;
    Ok(bytes)
}

pub(super) fn validate_envelope(bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() || bytes.len() as u64 > MAP_LIMIT {
        return Err("地图文件为空或超过 2 MiB。".into());
    }
    let text = std::str::from_utf8(bytes)
        .map_err(|_| "地图文件须为 UTF-8 GeoJSON。")?
        .trim_start_matches('\u{feff}');
    let value: Value = serde_json::from_str(text).map_err(|_| "地图文件不是有效的 GeoJSON。")?;
    if value["type"] != "FeatureCollection"
        || !value["features"]
            .as_array()
            .is_some_and(|features| (1..=500).contains(&features.len()))
    {
        return Err("地图须为含 1–500 个区域的 GeoJSON FeatureCollection。".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn download_map_geojson(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, MapDownloads>,
    id: String,
    url: String,
) -> Result<tauri::ipc::Response, String> {
    main_window(&window)?;
    valid_id(&id)?;
    let (sender, cancel) = oneshot::channel();
    {
        let mut active = state.0.lock().map_err(|_| "地图任务暂不可用。")?;
        if !active.is_empty() {
            return Err("已有地图下载，请等待或取消后重试。".into());
        }
        active.insert(id.clone(), Some(sender));
    }
    let result = tokio::select!(
        _ = cancel => Err("已取消地图下载。".into()),
        result = tokio::time::timeout(Duration::from_secs(18), download(&url)) => result.unwrap_or_else(|_| Err("地图下载超时。".into())),
    );
    state
        .0
        .lock()
        .map_err(|_| "地图任务状态不可用。")?
        .remove(&id);
    result.map(tauri::ipc::Response::new)
}

#[tauri::command]
pub fn cancel_map_geojson(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, MapDownloads>,
    id: String,
) -> Result<(), String> {
    main_window(&window)?;
    valid_id(&id)?;
    // Keep the slot occupied until the original task unwinds.
    if let Some(sender) = state
        .0
        .lock()
        .map_err(|_| "地图任务状态不可用。")?
        .get_mut(&id)
        .and_then(Option::take)
    {
        let _ = sender.send(());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn validates_source_and_origin_policy_before_network() {
        assert_eq!(
            map_url("https://example.com/map.json#ignored")
                .unwrap()
                .0
                .as_str(),
            "https://example.com/map.json"
        );
        for value in [
            "http://example.com/map",
            "https://example.com:444/map",
            "https://user:pass@example.com/map",
            "https://127.0.0.1/map",
            "https://localhost/map",
            "file:///map",
        ] {
            assert!(map_url(value).is_err());
        }
        for value in [
            "127.0.0.1",
            "10.1.2.3",
            "192.168.1.1",
            "100.64.0.1",
            "169.254.169.254",
            "::1",
            "::ffff:127.0.0.1",
            "fc00::1",
            "2001:db8::1",
        ] {
            assert!(!super::super::public_https::public_address(value.parse().unwrap()));
        }
    }
    #[test]
    fn requires_a_bounded_utf8_feature_collection() {
        assert!(validate_envelope(br#"{"type":"FeatureCollection","features":[{}]}"#).is_ok());
        for bytes in [
            b"{}".as_slice(),
            &[255],
            &vec![b' '; MAP_LIMIT as usize + 1],
        ] {
            assert!(validate_envelope(bytes).is_err());
        }
    }
}
