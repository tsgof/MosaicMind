fn validated_url(value: &str) -> Result<tauri::Url, String> {
    if value.chars().any(|c| c.is_whitespace() || c.is_control() || c == '\\') {
        return Err("链接含有无效字符".into());
    }
    let lower = value.to_ascii_lowercase();
    let prefix = if lower.starts_with("http://") { 7 } else if lower.starts_with("https://") { 8 } else {
        return Err("仅允许 HTTP/HTTPS 外部链接".into());
    };
    if value[prefix..].starts_with('/') { return Err("链接主机无效".into()); }
    let url = tauri::Url::parse(value).map_err(|_| "链接地址无效")?;
    if !["http", "https"].contains(&url.scheme()) || url.host_str().is_none()
        || !url.username().is_empty() || url.password().is_some() {
        return Err("链接协议、主机或凭据无效".into());
    }
    Ok(url)
}

#[tauri::command]
pub fn open_markdown_link(url: String) -> Result<(), String> {
    let url = validated_url(&url)?;
    #[cfg(target_os = "windows")]
    {
        use windows::{core::PCWSTR, Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL}};
        let target: Vec<u16> = url.as_str().encode_utf16().chain(Some(0)).collect();
        let verb: Vec<u16> = "open".encode_utf16().chain(Some(0)).collect();
        let result = unsafe { ShellExecuteW(None, PCWSTR(verb.as_ptr()), PCWSTR(target.as_ptr()), None, None, SW_SHOWNORMAL) };
        if result.0 as isize <= 32 { return Err("系统浏览器未能打开链接".into()); }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let program = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
        std::process::Command::new(program).arg(url.as_str()).spawn().map(|_| ()).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::validated_url;
    #[test]
    fn accepts_web_urls() {
        for url in ["https://example.com/a?q=x#fragment", "http://example.org", "HTTPS://example.com"] {
            assert!(validated_url(url).is_ok(), "{url}");
        }
    }
    #[test]
    fn rejects_protocols_paths_and_ambiguous_characters() {
        for url in ["javascript:alert(1)", "file:///C:/secret", "ipc://invoke", "data:text/html,hi", "//example.com", "../secret", "C:\\secret", "https:\\example.com", "https://example.com\n", " https://example.com", "https://", "https:///example.com", "https://example.com\0"] {
            assert!(validated_url(url).is_err(), "{url:?}");
        }
    }
    #[test]
    fn rejects_embedded_credentials() {
        assert!(validated_url("https://user:password@example.com").is_err());
        assert!(validated_url("https://user@example.com").is_err());
    }
}
