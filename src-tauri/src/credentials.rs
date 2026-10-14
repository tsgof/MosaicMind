//! Native API-key storage. Secrets never pass through SQLite, logs, backups, or sync.

#[cfg(windows)]
mod native {
    use std::{ffi::c_void, ptr, slice};
    use windows::core::PCWSTR;
    use windows::Win32::Security::Credentials::{CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_FLAGS, CRED_PERSIST, CRED_TYPE_GENERIC};

    fn wide(value: &str) -> Vec<u16> { value.encode_utf16().chain(std::iter::once(0)).collect() }

    pub fn set(target: &str, secret: &str) -> Result<(), String> {
        let target_w = wide(target);
        let mut secret_w = wide(secret);
        let credential = CREDENTIALW {
            Flags: CRED_FLAGS(0),
            Type: CRED_TYPE_GENERIC,
            TargetName: windows::core::PWSTR(target_w.as_ptr() as *mut u16),
            CredentialBlobSize: ((secret_w.len() - 1) * 2) as u32,
            CredentialBlob: secret_w.as_mut_ptr() as *mut u8,
            Persist: CRED_PERSIST(2), // CRED_PERSIST_LOCAL_MACHINE
            AttributeCount: 0,
            Attributes: ptr::null_mut(),
            Comment: windows::core::PWSTR::null(),
            UserName: windows::core::PWSTR::null(),
            ..Default::default()
        };
        unsafe { CredWriteW(&credential, 0).map_err(|_| "无法写入 Windows 安全凭据库".to_string()) }
    }

    pub fn get(target: &str) -> Result<Option<String>, String> {
        let target_w = wide(target);
        let mut credential: *mut CREDENTIALW = ptr::null_mut();
        let result = unsafe { CredReadW(PCWSTR(target_w.as_ptr()), CRED_TYPE_GENERIC, Some(0), &mut credential) };
        if result.is_err() { return Ok(None); }
        let value = unsafe {
            let item = &*credential;
            let bytes = slice::from_raw_parts(item.CredentialBlob, item.CredentialBlobSize as usize);
            if bytes.len() % 2 != 0 { None } else {
                let words = slice::from_raw_parts(bytes.as_ptr() as *const u16, bytes.len() / 2);
                String::from_utf16(words).ok()
            }
        };
        unsafe { CredFree(credential as *const c_void); }
        Ok(value)
    }

    pub fn delete(target: &str) -> Result<(), String> {
        let target_w = wide(target);
        let result = unsafe { CredDeleteW(PCWSTR(target_w.as_ptr()), CRED_TYPE_GENERIC, Some(0)) };
        if result.is_err() { return Ok(()); } // Delete is idempotent for one-click removal.
        Ok(())
    }
}

#[cfg(not(windows))]
mod native {
    pub fn set(_: &str, _: &str) -> Result<(), String> { Err("当前平台未启用系统安全凭据库".into()) }
    pub fn get(_: &str) -> Result<Option<String>, String> { Err("当前平台未启用系统安全凭据库".into()) }
    pub fn delete(_: &str) -> Result<(), String> { Err("当前平台未启用系统安全凭据库".into()) }
}

fn validate_target(target: &str) -> Result<(), String> {
    if target.is_empty() || target.len() > 512 || target.chars().any(|character| character.is_control()) {
        return Err("凭据标识无效".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn credential_set(target: String, secret: String) -> Result<(), String> {
    validate_target(&target)?;
    if secret.is_empty() || secret.len() > 4096 { return Err("API Key 为空或长度无效".into()); }
    tauri::async_runtime::spawn_blocking(move || native::set(&target, &secret)).await.map_err(|_| String::from("凭据写入任务失败"))?
}

#[tauri::command]
pub async fn credential_get(target: String) -> Result<Option<String>, String> {
    validate_target(&target)?;
    tauri::async_runtime::spawn_blocking(move || native::get(&target)).await.map_err(|_| String::from("凭据读取任务失败"))?
}

#[tauri::command]
pub async fn credential_delete(target: String) -> Result<(), String> {
    validate_target(&target)?;
    tauri::async_runtime::spawn_blocking(move || native::delete(&target)).await.map_err(|_| String::from("凭据删除任务失败"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_invalid_credential_targets() {
        assert!(validate_target("").is_err());
        assert!(validate_target("line\nfeed").is_err());
        assert!(validate_target("MosaicMind/AI/openai").is_ok());
    }
}
