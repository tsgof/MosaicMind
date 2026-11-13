use super::*;

pub(super) fn intent_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.intent"))
}
pub(super) fn publish_intent(dir: &Path, id: &str, intent: &Value) -> Result<(), String> {
    let bytes = serde_json::to_vec(intent).map_err(err)?;
    let target = intent_path(dir, id);
    if target.exists() {
        if crate::resource_files::read_bounded(&target, fmt::META_LIMIT)? != bytes {
            return Err("固定恢复意图与原请求不符".into());
        }
        return Ok(());
    }
    let stage = attempt_file(dir, "intent-part");
    let identity = write_new(&stage, &bytes)?;
    let result = publish_file(&stage, &target);
    clean_attempt(&stage, Some(identity));
    result
}
pub(super) fn load_intent(dir: &Path, id: &str, app_id: &str) -> Result<Value, String> {
    crate::resource_files::valid_id(id)?;
    let bytes = crate::resource_files::read_bounded(&intent_path(dir, id), fmt::META_LIMIT)?;
    let v = fmt::json_limited(&bytes)?;
    fmt::exact(
        &v,
        "id,target,packageHash,archiveHash,snapshotHash,mapping,assets",
    )?;
    if s(&v, "id")? != id || s(&v, "target")? != app_id {
        return Err("恢复意图的操作/目标身份不符".into());
    }
    Ok(v)
}
pub(super) async fn guard_new_task(p: &SqlitePool, dir: &Path, id: &str, app_id: &str) -> Result<(), String> {
    let mut intents = 0;
    for (index, entry) in fs::read_dir(dir).map_err(err)?.enumerate() {
        if index >= 100000 {
            return Err("恢复目录超预算，无法确认原操作；停止新任务".into());
        }
        let path = entry.map_err(err)?.path();
        if path.extension().is_none_or(|s| s != "intent") {
            continue;
        }
        intents += 1;
        if intents > 64 {
            return Err("恢复意图超过 64 条，停止新任务".into());
        }
        let prior = path
            .file_stem()
            .and_then(|s| s.to_str())
            .ok_or("恢复意图名称无效")?;
        if prior == id {
            return Err("此操作已有持久意图；请继续原恢复，不能重新选择包".into());
        }
        let intent = load_intent(dir, prior, app_id)?;
        if checked_receipt(p, &intent).await?.is_none() {
            return Err(format!("原恢复 {prior} 尚未确认提交；不能另开任务"));
        }
    }
    Ok(())
}
pub(super) fn restore_files(
    dir: &Path,
    root: &Path,
    id: &str,
    intent: &Value,
    v: &Value,
    cancel: &AtomicBool,
    app: Option<&tauri::AppHandle>,
) -> Result<(), String> {
    let assets = root.join("assets");
    fs::create_dir_all(&assets).map_err(err)?;
    let _pins = crate::document_export::pin_directory(&assets)?;
    let mut input = open(&dir.join(format!("{id}.package")))?;
    let (_, offset) = fmt::read_header(&mut input)?;
    input.seek(SeekFrom::Start(offset)).map_err(err)?;
    for a in rows(v, "asset_records")? {
        if cancel.load(Ordering::SeqCst) {
            return Err("恢复在提交前取消；私有任务文件保守保留".into());
        }
        let info = &intent["assets"][s(a, "id")?];
        let size = a["size_bytes"].as_u64().ok_or("长度错误")?;
        let storage = s(info, "storage")?;
        crate::resource_files::valid_id(storage)?;
        if info["reuse"] == true {
            if fmt::copy_bytes(&mut input, &mut std::io::sink(), size)? != s(a, "sha256")? {
                return Err("缓存资源校验失败".into());
            }
            verify_resource(
                &assets.join(format!("{storage}.bin")),
                size,
                s(a, "sha256")?,
            )?;
            continue;
        }
        let owned = dir.join(format!("{id}-{storage}.bin"));
        if owned.exists() {
            verify_resource(&owned, size, s(a, "sha256")?)?;
            if fmt::copy_bytes(&mut input, &mut std::io::sink(), size)? != s(a, "sha256")? {
                return Err("缓存资源哈希不符".into());
            }
        } else {
            let stage = attempt_file(dir, "resource-part");
            let mut out = OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&stage)
                .map_err(err)?;
            let identity = crate::document_export::file_identity(&out).ok();
            let result = (|| {
                if fmt::copy_observed(&mut input, &mut out, size, |remaining| {
                    if remaining > 0 {
                        if let Some(app) = app {
                            fault(app, "during-resource-pause")?;
                        }
                    }
                    Ok(())
                })? != s(a, "sha256")?
                {
                    return Err("资源写入哈希不符".into());
                }
                out.sync_all().map_err(err)
            })();
            drop(out);
            let result = result.and_then(|_| {
                verify_resource(&stage, size, s(a, "sha256")?)?;
                validate_bound_bytes(v, a, &stage)?;
                publish_file(&stage, &owned)
            });
            clean_attempt(&stage, identity);
            result?;
        }
        let target = assets.join(format!("{storage}.bin"));
        if target.exists() {
            if crate::document_export::file_identity(&open(&owned)?)?
                != crate::document_export::file_identity(&open(&target)?)?
            {
                return Err("目标存储 ID 被其他文件占用；未覆盖".into());
            }
        } else {
            publish_file(&owned, &target)?;
        }
        verify_resource(&target, size, s(a, "sha256")?)?;
        if let Some(app) = app {
            fault(app, "after-resource-pause")?;
        }
    }
    Ok(())
}
#[tauri::command]
pub async fn confirm_document_restore(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    id: String,
    state: tauri::State<'_, DocumentBackups>,
) -> Result<Value, String> {
    crate::resource_files::valid_id(&id)?;
    let p = pool(&app, &window).await?;
    let dir = private(&app)?;
    let _pins = crate::document_export::pin_directory(&dir)?;
    let root = app.path().app_data_dir().map_err(err)?;
    let mut jobs = state.jobs.lock().await;
    let intent = if intent_path(&dir, &id).exists() {
        load_intent(&dir, &id, &app.config().identifier)?
    } else {
        let j = jobs.get_mut(&id).ok_or("请先选择备份完成预检")?;
        if j.mode != "restore" || j.checked.len() != fmt::records(&j.snapshot).len() {
            return Err("只读预检未完成".into());
        }
        cancel_check(j)?;
        fmt::validate_targets(&j.snapshot, true)?;
        j.phase = "preparing".into();
        let target = dir.join(format!("{id}.package"));
        let archive_hash = if target.exists() {
            let (v, h) = fmt::verify_archive(&mut open(&target)?)?;
            if v != j.snapshot {
                return Err("固定缓存包不同".into());
            }
            h
        } else {
            write_package(
                &dir,
                &j.snapshot,
                if j.snapshot["legacy"] == true {
                    None
                } else {
                    j.source.as_mut()
                },
                &root.join("assets"),
                &j.cancel,
                &target,
            )?
        };
        let intent = json!({"id":id,"target":app.config().identifier,"packageHash":j.package_hash,"archiveHash":archive_hash,"snapshotHash":digest(&serde_json::to_vec(&j.snapshot).map_err(err)?),"mapping":j.mapping,"assets":j.assets});
        publish_intent(&dir, &id, &intent)?;
        intent
    };
    if let Some(r) = checked_receipt(&p, &intent).await? {
        if let Some(j) = jobs.get_mut(&id) {
            j.phase = "restored".into();
            j.result = r.clone();
        }
        return Ok(json!({"id":id,"phase":"restored","result":r}));
    }
    let (v, h) = fmt::verify_archive(&mut open(&dir.join(format!("{id}.package")))?)?;
    if h != s(&intent, "archiveHash")?
        || digest(&serde_json::to_vec(&v).map_err(err)?) != s(&intent, "snapshotHash")?
    {
        return Err("固定恢复缓存被修改，拒绝执行".into());
    }
    let cancel = state
        .cancel
        .lock()
        .map_err(err)?
        .entry(id.clone())
        .or_insert_with(|| Arc::new(AtomicBool::new(false)))
        .clone();
    cancel.store(false, Ordering::SeqCst);
    restore_files(&dir, &root, &id, &intent, &v, &cancel, Some(&app))?;
    if cancel.load(Ordering::SeqCst) {
        return Err("提交前已取消；原意图保留供核对".into());
    }
    if let Some(j) = jobs.get_mut(&id) {
        j.phase = "committing".into();
    }
    let _ = app.emit(
        "document-backup-progress",
        json!({"id":id,"phase":"committing","message":"整批事务提交中；此边界不能取消"}),
    );
    let result = commit(&p, &root, &intent, &v, Some(&app)).await?;
    if let Some(j) = jobs.get_mut(&id) {
        j.phase = "restored".into();
        j.result = result.clone();
    }
    Ok(json!({"id":id,"phase":"restored","result":result}))
}
#[tauri::command]
pub async fn inspect_document_restores(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
) -> Result<Value, String> {
    let p = pool(&app, &window).await?;
    let dir = private(&app)?;
    let _pins = crate::document_export::pin_directory(&dir)?;
    let mut results = vec![];
    for (index, entry) in fs::read_dir(&dir).map_err(err)?.enumerate() {
        if index >= 100000 {
            return Err("私有备份目录超过 100000 项；扫描未完成，保守保留并停止新任务".into());
        }
        let entry = entry.map_err(err)?;
        if entry.path().extension().is_none_or(|s| s != "intent") {
            continue;
        }
        if results.len() >= 64 {
            return Err("私有恢复意图超过 64 条；保守保留，停止扫描".into());
        }
        let id = entry
            .path()
            .file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned();
        let intent = load_intent(&dir, &id, &app.config().identifier)?;
        let result = checked_receipt(&p, &intent).await;
        results.push(match result {
            Ok(Some(r)) => json!({"id":id,"phase":"restored","result":r}),
            Ok(None) => json!({"id":id,"phase":"uncommitted","result":null}),
            Err(e) => json!({"id":id,"phase":"unknown","error":e}),
        });
    }
    Ok(json!(results))
}
