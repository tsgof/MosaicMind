use std::{fs::OpenOptions, io::Write, path::Path, time::{SystemTime, UNIX_EPOCH}};
use tauri::Manager;

fn write_backup(directory: &Path, contents: &str) -> Result<String, String> {
    if contents.len() > 32 * 1024 * 1024 {
        return Err("备份超过 32 MB 限制".into());
    }
    let envelope: serde_json::Value = serde_json::from_str(contents).map_err(|_| "备份格式无效")?;
    if envelope["payload"].as_str().is_none() || envelope["sha256"].as_str().is_none() {
        return Err("备份格式无效".into());
    }
    std::fs::create_dir_all(directory).map_err(|_| "无法创建备份目录，请检查磁盘空间及权限")?;
    let timestamp = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|_| "系统时间无效")?.as_nanos();
    let path = directory.join(format!("MosaicMind-{timestamp}.mosaicmind-backup.json"));
    let mut file = OpenOptions::new().write(true).create_new(true).open(&path).map_err(|_| "无法创建备份文件")?;
    let result = (|| {
        file.write_all(contents.as_bytes()).map_err(|_| "备份写入失败")?;
        file.sync_all().map_err(|_| "备份落盘失败")?;
        let stored = std::fs::read(&path).map_err(|_| "无法回读备份")?;
        if stored != contents.as_bytes() { return Err("备份回读校验失败"); }
        Ok(path.to_string_lossy().into_owned())
    })();
    drop(file);
    if result.is_err() { let _ = std::fs::remove_file(&path); }
    result.map_err(str::to_owned)
}

#[tauri::command]
pub async fn write_local_backup(app: tauri::AppHandle, contents: String) -> Result<String, String> {
    // No caller-supplied path, generic filesystem permission, settings, or credentials.
    let directory = app.path().app_local_data_dir().map_err(|_| "无法定位本地目录")?.join("backups");
    tauri::async_runtime::spawn_blocking(move || write_backup(&directory, &contents)).await.map_err(|_| "备份任务失败")?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_and_verifies_without_overwriting_and_rejects_invalid_input() {
        let dir = std::env::temp_dir().join(format!("mosaicmind-backup-test-{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        let contents = r#"{"payload":"{}","sha256":"test"}"#;
        let first = write_backup(&dir, contents).unwrap();
        let second = write_backup(&dir, contents).unwrap();
        assert_ne!(first, second);
        assert_eq!(std::fs::read_to_string(first).unwrap(), contents);
        assert!(write_backup(&dir, "invalid").is_err());
        std::fs::remove_dir_all(dir).unwrap();
    }
}
