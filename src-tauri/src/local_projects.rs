use std::path::Path;
use tauri::Manager;

fn validate_id(id: &str) -> Result<(), String> {
    let valid_shape = id.len() == 36
        && id.chars().enumerate().all(|(index, character)| {
            if [8, 13, 18, 23].contains(&index) {
                character == '-'
            } else {
                character.is_ascii_hexdigit()
            }
        });
    if !valid_shape { return Err("项目 ID 格式无效".into()); }
    Ok(())
}

fn ensure_child_directory(root: &Path, id: &str) -> Result<String, String> {
    validate_id(id)?;
    std::fs::create_dir_all(root).map_err(|_| "无法创建本地项目目录，请检查磁盘空间与权限")?;
    let canonical_root = root.canonicalize().map_err(|_| "无法访问本地项目目录")?;
    let destination = canonical_root.join(id.to_ascii_lowercase());
    std::fs::create_dir_all(&destination).map_err(|_| "无法创建项目目录，请检查磁盘空间与权限")?;
    let canonical_destination = destination.canonicalize().map_err(|_| "无法确认项目目录")?;
    if !canonical_destination.starts_with(&canonical_root) {
        return Err("项目目录超出应用数据目录范围".into());
    }
    Ok(canonical_destination.to_string_lossy().into_owned())
}

#[tauri::command]
pub async fn create_project_directory(app: tauri::AppHandle, project_id: String) -> Result<String, String> {
    validate_id(&project_id)?;
    let root = app.path().app_local_data_dir().map_err(|_| "无法定位应用本地数据目录")?.join("projects");
    tauri::async_runtime::spawn_blocking(move || ensure_child_directory(&root, &project_id))
        .await.map_err(|_| "本地目录任务失败")?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn validates_ids_and_keeps_created_directories_inside_the_managed_root() {
        let root = std::env::temp_dir().join(format!("mosaicmind-projects-{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()));
        let path = ensure_child_directory(&root, "01234567-89ab-cdef-0123-456789abcdef").unwrap();
        assert!(Path::new(&path).starts_with(root.canonicalize().unwrap()));
        assert!(ensure_child_directory(&root, "../escape").is_err());
        std::fs::remove_dir_all(root).unwrap();
    }
}
