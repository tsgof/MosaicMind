use super::{
    main_window, media::inspect_media, public_https::public_https_client, valid_id, FILE_LIMIT,
};
use reqwest::{header, Url};
use std::{collections::VecDeque, sync::Mutex, time::Duration};
use tokio::sync::oneshot;

#[derive(Default)]
struct Downloads {
    active: Option<(String, Option<oneshot::Sender<()>>)>,
    cancelled_early: VecDeque<String>,
}
#[derive(Default)]
pub struct ExternalVideoDownloads(Mutex<Downloads>);

fn video_url(raw: &str) -> Result<(Url, String), String> {
    let invalid = "只接受不含凭据、使用默认端口的公网 HTTPS 视频地址。";
    if raw.len() > 2048 || raw.chars().any(char::is_control) {
        return Err(invalid.into());
    }
    let mut url = Url::parse(raw).map_err(|_| invalid)?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port_or_known_default() != Some(443)
    {
        return Err(invalid.into());
    }
    let host = url
        .domain()
        .filter(|host| {
            host.contains('.')
                && !host.ends_with('.')
                && !host.ends_with(".localhost")
                && !host.ends_with(".local")
        })
        .ok_or(invalid)?
        .to_owned();
    if !url.path().to_ascii_lowercase().ends_with(".mp4") {
        return Err("只支持 MP4 直链。".into());
    }
    url.set_fragment(None);
    Ok((url, host))
}

fn append_bounded(bytes: &mut Vec<u8>, chunk: &[u8]) -> Result<(), String> {
    if (bytes.len() + chunk.len()) as u64 > FILE_LIMIT {
        return Err("视频超过 8 MiB。".into());
    }
    bytes.extend_from_slice(chunk);
    Ok(())
}

async fn download(raw: &str) -> Result<Vec<u8>, String> {
    let (url, host) = video_url(raw)?;
    let mut response = public_https_client(&host)
        .await?
        .get(url)
        .header(header::ACCEPT, "video/mp4")
        .send()
        .await
        .map_err(|_| "无法连接视频来源或验证 HTTPS 证书。")?;
    if response.status().is_redirection() {
        return Err("不跟随跳转，请核对最终视频地址。".into());
    }
    if response.status() != reqwest::StatusCode::OK {
        return Err(format!(
            "视频来源返回 HTTP {}。",
            response.status().as_u16()
        ));
    }
    if response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(';').next())
        .is_none_or(|mime| !mime.trim().eq_ignore_ascii_case("video/mp4"))
    {
        return Err("视频来源未返回 MP4 类型。".into());
    }
    if response
        .content_length()
        .is_some_and(|size| size > FILE_LIMIT)
    {
        return Err("视频超过 8 MiB。".into());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| "读取视频时连接中断。")? {
        append_bounded(&mut bytes, &chunk)?;
    }
    if inspect_media(&bytes, "mp4").is_none() {
        return Err("视频文件头无效。".into());
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn download_external_video(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ExternalVideoDownloads>,
    id: String,
    url: String,
) -> Result<tauri::ipc::Response, String> {
    main_window(&window)?;
    valid_id(&id)?;
    let (sender, cancel) = oneshot::channel();
    {
        let mut state = state.0.lock().map_err(|_| "视频加载状态不可用。")?;
        if let Some(index) = state.cancelled_early.iter().position(|value| value == &id) {
            state.cancelled_early.remove(index);
            return Err("已取消视频加载。".into());
        }
        if state.active.is_some() {
            return Err("已有外链视频正在加载，请稍后重试。".into());
        }
        state.active = Some((id, Some(sender)));
    }
    let result = tokio::select! {
        biased;
        _ = cancel => Err("已取消视频加载。".into()),
        result = tokio::time::timeout(Duration::from_secs(18), download(&url)) => result.unwrap_or_else(|_| Err("视频加载超时。".into())),
    };
    state.0.lock().map_err(|_| "视频加载状态不可用。")?.active = None;
    result.map(tauri::ipc::Response::new)
}

#[tauri::command]
pub fn cancel_external_video(
    window: tauri::WebviewWindow,
    state: tauri::State<'_, ExternalVideoDownloads>,
    id: String,
) -> Result<(), String> {
    main_window(&window)?;
    valid_id(&id)?;
    let mut state = state.0.lock().map_err(|_| "视频加载状态不可用。")?;
    if let Some((_, sender)) = state
        .active
        .as_mut()
        .filter(|(active_id, _)| active_id == &id)
    {
        if let Some(sender) = sender.take() {
            let _ = sender.send(());
        }
    } else if !state.cancelled_early.contains(&id) {
        if state.cancelled_early.len() >= 32 {
            state.cancelled_early.pop_front();
        }
        state.cancelled_early.push_back(id);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn external_video_url_only_admits_https_mp4_sources() {
        let (url, host) = video_url("https://example.com/clip.MP4?t=123#fragment").unwrap();
        assert_eq!(url.as_str(), "https://example.com/clip.MP4?t=123");
        assert_eq!(host, "example.com");
        for bad in [
            "https://user@example.com/a.mp4",
            "http://example.com/a.mp4",
            "https://example.com:8443/a.mp4",
            "https://[::1]/a.mp4",
            "https://127.0.0.1/a.mp4",
            "https://some.local/a.mp4",
            "https://example.com/a.m3u8",
        ] {
            assert!(video_url(bad).is_err(), "{bad}");
        }
    }
    #[test]
    fn external_video_chunks_do_not_exceed_limit() {
        let mut bytes = vec![0; FILE_LIMIT as usize - 1];
        append_bounded(&mut bytes, &[1]).unwrap();
        assert!(append_bounded(&mut bytes, &[2]).is_err());
        assert_eq!(bytes.len(), FILE_LIMIT as usize);
    }
}
