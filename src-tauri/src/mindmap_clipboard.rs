use serde::{Deserialize, Serialize};
const TEXT_LIMIT: usize = 256 * 1024;
#[derive(Serialize, Deserialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardRecord {
    text: String,
    token: Option<String>,
    sequence: u32,
}
fn validate_text(text: &str) -> Result<(), String> {
    if text.len() > TEXT_LIMIT {
        return Err("剪贴板文本最多 256 KiB".into());
    }
    if text.contains('\0') {
        return Err("剪贴板文本不能包含 NUL".into());
    }
    Ok(())
}
fn decode_unicode(units: &[u16], limit: usize) -> Result<String, String> {
    let end = units
        .iter()
        .position(|u| *u == 0)
        .ok_or("剪贴板 Unicode 文本缺少结束符")?;
    let text = String::from_utf16(&units[..end]).map_err(|_| "剪贴板包含无效 UTF-16")?;
    if text.len() > limit {
        return Err("剪贴板文本超过大小限制".into());
    }
    Ok(text)
}
fn confirmed_write(
    text: &str,
    token: &str,
    record: ClipboardRecord,
) -> Result<ClipboardRecord, String> {
    if record.text != text || record.token.as_deref() != Some(token) || record.sequence == 0 {
        return Err("系统剪贴板写入后已被更新或未能确认，请重新复制；源分支保留".into());
    }
    Ok(record)
}
#[cfg(windows)]
mod native {
    use super::*;
    use windows::{
        core::w,
        Win32::{
            Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND},
            System::{DataExchange::*, Memory::*},
        },
    };
    const UNICODE: u32 = 13;
    struct Clipboard;
    impl Drop for Clipboard {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseClipboard();
            }
        }
    }
    fn open(owner: Option<HWND>) -> Result<Clipboard, String> {
        for attempt in 0..6 {
            if unsafe { OpenClipboard(owner) }.is_ok() {
                return Ok(Clipboard);
            }
            if attempt < 5 {
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
        }
        Err("无法访问系统剪贴板（可能被占用或权限受限），请重试；原图未修改".into())
    }
    fn marker_format() -> Result<u32, String> {
        let format = unsafe { RegisterClipboardFormatW(w!("MosaicMind.Branch.Token.v1")) };
        if format == 0 {
            Err("注册导图剪贴板格式失败".into())
        } else {
            Ok(format)
        }
    }
    struct Memory(HGLOBAL);
    impl Drop for Memory {
        fn drop(&mut self) {
            unsafe {
                let _ = GlobalFree(Some(self.0));
            }
        }
    }
    fn allocate(text: &str) -> Result<Memory, String> {
        let units: Vec<u16> = text.encode_utf16().chain([0]).collect();
        let handle = unsafe { GlobalAlloc(GMEM_MOVEABLE, units.len() * 2) }
            .map_err(|e| format!("分配剪贴板内存失败：{e}"))?;
        let memory = Memory(handle);
        let ptr = unsafe { GlobalLock(handle) };
        if ptr.is_null() {
            return Err("锁定剪贴板内存失败".into());
        }
        unsafe {
            std::ptr::copy_nonoverlapping(units.as_ptr(), ptr.cast::<u16>(), units.len());
            let _ = GlobalUnlock(handle);
        }
        Ok(memory)
    }
    fn publish(format: u32, memory: Memory) -> Result<(), String> {
        unsafe { SetClipboardData(format, Some(HANDLE(memory.0 .0))) }
            .map_err(|e| format!("写入系统剪贴板失败：{e}"))?;
        std::mem::forget(memory); // Ownership transfers to Windows only on success.
        Ok(())
    }
    fn read_format(format: u32, limit: usize) -> Result<String, String> {
        let handle =
            unsafe { GetClipboardData(format) }.map_err(|e| format!("读取系统剪贴板失败：{e}"))?;
        let memory = HGLOBAL(handle.0);
        let bytes = unsafe { GlobalSize(memory) };
        if bytes < 2 || bytes % 2 != 0 || bytes > (limit + 1) * 2 + 16 {
            return Err("剪贴板文本无效或超过大小限制".into());
        }
        let ptr = unsafe { GlobalLock(memory) };
        if ptr.is_null() {
            return Err("无法锁定系统剪贴板文本".into());
        }
        let result = decode_unicode(
            unsafe { std::slice::from_raw_parts(ptr.cast::<u16>(), bytes / 2) },
            limit,
        );
        unsafe {
            let _ = GlobalUnlock(memory);
        }
        result
    }
    pub fn read() -> Result<ClipboardRecord, String> {
        let _guard = open(None)?;
        if unsafe { IsClipboardFormatAvailable(UNICODE) }.is_err() {
            return Err("系统剪贴板没有 Unicode 纯文本；原图未修改".into());
        }
        let text = read_format(UNICODE, TEXT_LIMIT)?;
        validate_text(&text)?;
        let format = marker_format()?;
        // Invalid or foreign metadata never grants access to our in-memory branch cache.
        let token = if unsafe { IsClipboardFormatAvailable(format) }.is_ok() {
            read_format(format, 100).ok()
        } else {
            None
        };
        let sequence = unsafe { GetClipboardSequenceNumber() };
        Ok(ClipboardRecord {
            text,
            token,
            sequence,
        })
    }
    pub fn write(owner: usize, text: String, token: String) -> Result<ClipboardRecord, String> {
        validate_text(&text)?;
        if token.is_empty()
            || token.len() > 100
            || !token
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-')
        {
            return Err("剪贴板操作标记无效".into());
        }
        let format = marker_format()?;
        // Allocate before EmptyClipboard so allocation failures preserve existing contents.
        let content = allocate(&text)?;
        let marker = allocate(&token)?;
        let guard = open(Some(HWND(owner as *mut _)))?;
        unsafe { EmptyClipboard() }.map_err(|e| format!("清空剪贴板失败：{e}"))?;
        publish(UNICODE, content)?;
        publish(format, marker)?;
        // Windows may finalize the sequence when the clipboard closes. Re-open and
        // read back both formats instead of acknowledging a pre-close sequence.
        drop(guard);
        confirmed_write(&text, &token, read()?)
    }
}
#[tauri::command]
pub async fn mindmap_clipboard_read(
    window: tauri::WebviewWindow,
) -> Result<ClipboardRecord, String> {
    if window.label() != "main" {
        return Err("仅主窗口可读取剪贴板".into());
    }
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(native::read)
            .await
            .map_err(|_| "剪贴板读取任务失败".to_string())?
    }
    #[cfg(not(windows))]
    {
        Err("系统剪贴板当前仅支持 Windows".into())
    }
}
#[tauri::command]
pub async fn mindmap_clipboard_write(
    window: tauri::WebviewWindow,
    text: String,
    token: String,
) -> Result<ClipboardRecord, String> {
    if window.label() != "main" {
        return Err("仅主窗口可写入剪贴板".into());
    }
    #[cfg(windows)]
    {
        let owner = window.hwnd().map_err(|e| e.to_string())?.0 as usize;
        tauri::async_runtime::spawn_blocking(move || native::write(owner, text, token))
            .await
            .map_err(|_| "剪贴板写入任务失败".to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (text, token);
        Err("系统剪贴板当前仅支持 Windows".into())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn text_limits_and_nul() {
        assert!(validate_text(&"a".repeat(TEXT_LIMIT)).is_ok());
        assert!(validate_text(&"中".repeat(TEXT_LIMIT / 3 + 1)).is_err());
        assert!(validate_text("a\0b").is_err());
    }
    #[test]
    fn write_receipt_requires_exact_readback() {
        let record = || ClipboardRecord {
            text: "one".into(),
            token: Some("token".into()),
            sequence: 42,
        };
        assert!(confirmed_write("one", "token", record()).is_ok());
        assert!(confirmed_write("changed", "token", record()).is_err());
        assert!(confirmed_write("one", "foreign", record()).is_err());
        let mut unconfirmed = record();
        unconfirmed.sequence = 0;
        assert!(confirmed_write("one", "token", unconfirmed).is_err());
    }
    #[test]
    fn unicode_is_bounded_and_strict() {
        assert_eq!(
            decode_unicode(&[0x4e2d, 0xd83d, 0xde00, 0], 20).unwrap(),
            "中😀"
        );
        assert!(decode_unicode(&[0xd800, 0], 20).is_err());
        assert!(decode_unicode(&[1, 2], 20).is_err());
        assert!(decode_unicode(&[0x4e2d, 0], 2).is_err());
    }
}
