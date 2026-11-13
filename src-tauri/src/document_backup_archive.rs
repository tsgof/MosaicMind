use super::*;

pub(super) fn write_new(path: &Path, bytes: &[u8]) -> Result<(u32, u64), String> {
    let mut f = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(err)?;
    let identity = crate::document_export::file_identity(&f)?;
    f.write_all(bytes).and_then(|_| f.sync_all()).map_err(err)?;
    drop(f);
    let stored = crate::resource_files::read_bounded(path, fmt::META_LIMIT)?;
    if stored != bytes {
        return Err("私有意图回读不符".into());
    }
    Ok(identity)
}
pub(super) fn publish_file(stage: &Path, target: &Path) -> Result<(), String> {
    fs::hard_link(stage, target)
        .map_err(|_| "不覆盖发布失败：名称已存在或文件系统不支持".to_owned())?;
    open(target)?;
    Ok(())
}
pub(super) fn archive_write(
    output: &mut File,
    v: &Value,
    source: Option<&mut File>,
    asset_root: &Path,
    cancel: &AtomicBool,
) -> Result<(), String> {
    let bytes = serde_json::to_vec(v).map_err(err)?;
    let total = bytes.len() as u64
        + 80
        + rows(v, "asset_records")?
            .iter()
            .map(|a| a["size_bytes"].as_u64().unwrap_or(fmt::TOTAL_LIMIT))
            .sum::<u64>();
    if total > fmt::TOTAL_LIMIT {
        return Err("总包超过 512 MiB；未清理或修改源数据".into());
    }
    fmt::write_header(output, &bytes)?;
    let mut source = source;
    if let Some(f) = source.as_mut() {
        let (_, offset) = fmt::read_header(f)?;
        f.seek(SeekFrom::Start(offset)).map_err(err)?;
    }
    for a in rows(v, "asset_records")? {
        if cancel.load(Ordering::SeqCst) {
            return Err("任务已取消".into());
        }
        let n = a["size_bytes"].as_u64().ok_or("资源长度无效")?;
        let h = if let Some(f) = source.as_mut() {
            fmt::copy_bytes(f, output, n)?
        } else {
            let storage = s(a, "source")?
                .strip_prefix("mosaicmind-asset://")
                .ok_or("存储身份无效")?;
            let path = asset_root.join(format!("{storage}.bin"));
            let mut f = open(&path)?;
            if f.metadata().map_err(err)?.len() != n {
                return Err("资源长度与快照清单不一致".into());
            }
            validate_bound_bytes(v, a, &path)?;
            fmt::copy_bytes(&mut f, output, n)?
        };
        if h != s(a, "sha256")? {
            return Err(format!("资源 {} 字节与快照不一致；完整备份失败", a["id"]));
        }
    }
    output.sync_all().map_err(err)
}
pub(super) fn validate_bound_bytes(v: &Value, a: &Value, path: &Path) -> Result<(), String> {
    for b in rows(v, "bindings")?
        .iter()
        .filter(|b| b["asset_id"] == a["id"])
    {
        let bytes = crate::resource_files::read_bounded(path, crate::resource_files::FILE_LIMIT)?;
        let info = crate::resource_files::inspect(&bytes, s(b, "name")?)?;
        if info["sha256"] != b["sha256"]
            || info["size"] != b["size"]
            || info["mime"] != b["mime"]
            || info["kind"] != b["kind"]
        {
            return Err("资源类型或字节与授权描述不一致".into());
        }
    }
    Ok(())
}
pub(super) fn archive_owned(
    path: &Path,
    v: &Value,
    source: Option<&mut File>,
    asset_root: &Path,
    cancel: &AtomicBool,
) -> (Result<String, String>, Option<(u32, u64)>) {
    let Ok(mut f) = OpenOptions::new().create_new(true).write(true).open(path) else {
        return (Err("独占暂存创建失败，未接管已有文件".into()), None);
    };
    let identity = crate::document_export::file_identity(&f).ok();
    let result = archive_write(&mut f, v, source, asset_root, cancel);
    drop(f);
    let result = result.and_then(|_| fmt::verify_archive(&mut open(path)?).map(|(_, h)| h));
    (result, identity)
}
#[cfg(test)]
pub(super) fn archive(
    path: &Path,
    v: &Value,
    source: Option<&mut File>,
    asset_root: &Path,
    cancel: &AtomicBool,
) -> Result<String, String> {
    archive_owned(path, v, source, asset_root, cancel).0
}
pub(super) fn attempt_file(dir: &Path, suffix: &str) -> PathBuf {
    static SEQUENCE: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let sequence = SEQUENCE.fetch_add(1, Ordering::SeqCst);
    let n = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    dir.join(format!(
        "{n:x}-{}-{sequence:x}.{suffix}",
        std::process::id()
    ))
}
pub(super) fn clean_attempt(path: &Path, identity: Option<(u32, u64)>) {
    if let Some(id) = identity {
        let _ = crate::document_export::remove_owned(path, id);
    }
}
pub(super) fn write_package(
    dir: &Path,
    v: &Value,
    source: Option<&mut File>,
    assets: &Path,
    cancel: &AtomicBool,
    target: &Path,
) -> Result<String, String> {
    let stage = attempt_file(dir, "part");
    let (result, identity) = archive_owned(&stage, v, source, assets, cancel);
    let result = result.and_then(|h| {
        if cancel.load(Ordering::SeqCst) {
            return Err("任务已取消".into());
        }
        publish_file(&stage, target)?;
        let (_, actual) = fmt::verify_archive(&mut open(target)?)?;
        if actual != h {
            return Err("发布后回读不符".into());
        }
        Ok(h)
    });
    clean_attempt(&stage, identity);
    result
}
#[tauri::command]
pub async fn finish_document_backup(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    id: String,
    state: tauri::State<'_, DocumentBackups>,
) -> Result<Value, String> {
    pool(&app, &window).await?;
    let mut jobs = state.jobs.lock().await;
    let j = jobs.get_mut(&id).ok_or("备份任务不存在")?;
    if j.mode != "create" {
        return Err("不是创建备份任务".into());
    }
    cancel_check(j)?;
    if j.checked.len() != fmt::records(&j.snapshot).len() {
        return Err("正文校验未完成".into());
    }
    fmt::validate_targets(&j.snapshot, true)?;
    let dir = private(&app)?;
    let _pins = crate::document_export::pin_directory(&dir)?;
    let target = dir.join(format!("{id}.mosaicmind-backup"));
    j.phase = "writing".into();
    let h = if target.exists() {
        let (v, h) = fmt::verify_archive(&mut open(&target)?)?;
        if v != j.snapshot {
            return Err("固定备份 ID 对应文件已变化".into());
        }
        h
    } else {
        write_package(
            &dir,
            &j.snapshot,
            None,
            &app.path().app_data_dir().map_err(err)?.join("assets"),
            &j.cancel,
            &target,
        )?
    };
    j.package_hash = h;
    j.phase = "complete".into();
    j.result = json!({"path":target.to_string_lossy(),"complete":true});
    Ok(summary(&id, j))
}
