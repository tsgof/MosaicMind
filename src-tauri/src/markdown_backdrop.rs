use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;

const LIMIT: u64 = 30 * 1024 * 1024;

#[derive(Serialize)]
pub struct PickedBackdrop {
    name: String,
    mime: &'static str,
    data: String,
}

fn encode_image(name: String, bytes: &[u8]) -> Result<PickedBackdrop, String> {
    if bytes.is_empty() || bytes.len() as u64 > LIMIT { return Err("背景图片须非空且不超过 30 MiB".into()); }
    let mime = match image::guess_format(bytes).map_err(|_| "无法识别图片，请选择 PNG、JPEG、WebP、GIF、AVIF 或 BMP")? {
        image::ImageFormat::Png => "image/png",
        image::ImageFormat::Jpeg => "image/jpeg",
        image::ImageFormat::WebP => "image/webp",
        image::ImageFormat::Gif => "image/gif",
        image::ImageFormat::Avif => "image/avif",
        image::ImageFormat::Bmp => "image/bmp",
        _ => return Err("请选择 PNG、JPEG、WebP、GIF、AVIF 或 BMP 图片".into()),
    };
    Ok(PickedBackdrop { name: name.chars().take(160).collect(), mime, data: STANDARD.encode(bytes) })
}

/// No path argument or durable file grant. Only the file explicitly selected in
/// the OS dialog is read, with the existing path/handle/budget guards.
#[tauri::command]
pub async fn pick_markdown_backdrop(window: tauri::WebviewWindow) -> Result<Option<PickedBackdrop>, String> {
    if window.label() != "main" { return Err("仅工作区主窗口可选择背景图片".into()); }
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(windows)]
        {
            let paths = crate::document_files::native_pick_files(
                "背景图片\0*.png;*.jpg;*.jpeg;*.webp;*.gif;*.avif;*.bmp\0\0",
                "选择 Markdown 背景图片（最多 30 MiB）\0", 1)?;
            if paths.len() > 1 { return Err("一次只能选择一张背景图片".into()); }
            let Some(path) = paths.into_iter().next() else { return Ok(None); };
            let bytes = crate::resource_files::read_bounded(&path, LIMIT)?;
            let name = path.file_name().ok_or("图片名称无效")?.to_string_lossy().into_owned();
            encode_image(name, &bytes).map(Some)
        }
        #[cfg(not(windows))]
        { Err("此版本原生背景选择暂支持 Windows".into()) }
    }).await.map_err(|_| "背景图片选择任务失败")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn detects_raster_bytes_instead_of_trusting_extensions_and_returns_no_path() {
        let bytes = STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==").unwrap();
        let result = encode_image("合成图片.unknown".into(), &bytes).unwrap();
        assert_eq!(result.mime, "image/png");
        assert_eq!(STANDARD.decode(&result.data).unwrap(), bytes);
        let json = serde_json::to_value(result).unwrap();
        assert_eq!(json.as_object().unwrap().len(), 3);
        assert!(json.get("path").is_none());
    }
    #[test]
    fn rejects_empty_active_content_and_over_budget_data() {
        for bytes in [b"".as_slice(), b"<svg onload='evil()'/>".as_slice(), b"MZ executable".as_slice()] {
            assert!(encode_image("image.png".into(), bytes).is_err());
        }
        assert!(encode_image("image.png".into(), &vec![0; LIMIT as usize + 1]).is_err());
    }
}
