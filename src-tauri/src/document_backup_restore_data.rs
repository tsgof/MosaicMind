use super::*;

pub(super) fn remap(v: &Value, mapping: &Value) -> Result<Value, String> {
    let mut result = v.clone();
    for (table, _) in maps::tables(v).iter() {
        if table.starts_with("mindmap_") || table.starts_with("whiteboard_") {
            continue;
        }
        for (row, original) in result["tables"][table]
            .as_array_mut()
            .ok_or("表无效")?
            .iter_mut()
            .zip(rows(v, table)?)
        {
            if table == &"bindings" {
                let key = format!("{}:{}", s(original, "note_id")?, s(original, "id")?);
                row["id"] = json!(mapped(mapping, "bindings", &key)?);
            } else if original.get("id").is_some() {
                row["id"] = json!(mapped(mapping, table, s(original, "id")?)?);
            }
            for (key, target) in [
                ("workspace_id", "workspaces"),
                ("project_id", "projects"),
                ("parent_id", "folders"),
                ("folder_id", "folders"),
                ("note_id", "notes"),
                ("source_note_id", "notes"),
                ("target_note_id", "notes"),
                ("asset_id", "asset_records"),
                ("tag_id", "tags"),
            ] {
                if let Some(id) = original[key].as_str() {
                    row[key] = json!(mapped(mapping, target, id)?);
                }
            }
            if *table == "notes" || *table == "note_versions" {
                let key = format!("{table}:{}", s(original, "id")?);
                let c = content(s(original, "content_json")?)?;
                if let Some(source) = c["source"].as_str() {
                    let note = if *table == "notes" {
                        s(original, "id")?
                    } else {
                        s(original, "note_id")?
                    };
                    let mut source16: Vec<u16> = source.encode_utf16().collect();
                    let mut changed = false;
                    for target in v["targets"][&key]
                        .as_array()
                        .ok_or("缺少 AST 目标")?
                        .iter()
                        .rev()
                    {
                        if let Some(id) = s(target, "url")?.strip_prefix("mosaicmind-resource:") {
                            let value = format!(
                                "mosaicmind-resource:{}",
                                mapped(mapping, "bindings", &format!("{note}:{id}"))?
                            );
                            let a = target["start"].as_u64().ok_or("位置无效")? as usize;
                            let b = target["end"].as_u64().ok_or("位置无效")? as usize;
                            source16.splice(a..b, value.encode_utf16());
                            changed = true;
                        }
                    }
                    if changed {
                        let source = String::from_utf16(&source16).map_err(err)?;
                        let mut c = c;
                        c["source"] = json!(source);
                        row["plain_text"] = c["source"].clone();
                        row["content_json"] = json!(serde_json::to_string(&c).map_err(err)?);
                    }
                }
                if *table == "note_versions" {
                    row["content_hash"] = json!(crate::note_history::framed(
                        "mosaicmind.content-json.v1",
                        &[s(row, "content_json")?]
                    ));
                    row["snapshot_hash"] = json!(crate::note_history::framed(
                        "mosaicmind.snapshot.v1",
                        &[s(row, "title")?, s(row, "content_json")?]
                    ));
                    row["hash_state"] = json!("verified-v1");
                    row["operation_id"] = Value::Null;
                    row["restored_from"] = original["restored_from"]
                        .as_str()
                        .and_then(|id| mapping["note_versions"][id].as_str())
                        .map_or(Value::Null, |s| json!(s));
                }
            }
        }
    }
    maps::remap(v, mapping, &mut result)?;
    crate::whiteboard_backup::remap(v, mapping, &mut result)?;
    crate::navigation_backup::remap(&mut result)?;
    Ok(result)
}
pub(crate) async fn insert(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    table: &str,
    cols: &str,
    row: &Value,
    suffix: &str,
) -> Result<(), String> {
    let columns: Vec<_> = cols.split(',').collect();
    let placeholders = vec!["?"; columns.len()].join(",");
    let sql = format!("INSERT INTO {table}({cols}) VALUES({placeholders}) {suffix}");
    let mut query = sqlx::query(&sql);
    for c in columns {
        query = match &row[c] {
            Value::Null => query.bind(Option::<String>::None),
            Value::String(v) => query.bind(v),
            Value::Number(n) => query.bind(n.as_i64().ok_or("整数无法写入")?),
            _ => return Err("数据库字段类型不支持".into()),
        };
    }
    query.execute(&mut **tx).await.map_err(err)?;
    Ok(())
}
pub(super) async fn receipt(p: &SqlitePool, id: &str, request_hash: &str) -> Result<Option<Value>, String> {
    let r: Option<(String, String)> = sqlx::query_as(
        "SELECT request_hash,result_json FROM document_backup_restores WHERE operation_id=?",
    )
    .bind(id)
    .fetch_optional(p)
    .await
    .map_err(|_| "恢复收据不可读，结果未知；不能换 ID 重试".to_owned())?;
    match r {
        Some((h, result)) => {
            if h != request_hash {
                return Err("同 operationId 的不同恢复请求被拒绝".into());
            }
            let result = fmt::json_limited(result.as_bytes())?;
            fmt::exact(
                &result,
                if result.get("bookmarks").is_some() {
                    "operationId,packageHash,notes,history,resources,mapping,committed,mindmaps,mindmapHistory,whiteboards,whiteboardHistory,bookmarks"
                } else if result.get("whiteboards").is_some() {
                    "operationId,packageHash,notes,history,resources,mapping,committed,mindmaps,mindmapHistory,whiteboards,whiteboardHistory"
                } else if result.get("mindmaps").is_some() {
                    "operationId,packageHash,notes,history,resources,mapping,committed,mindmaps,mindmapHistory"
                } else {
                    "operationId,packageHash,notes,history,resources,mapping,committed"
                },
            )?;
            if result["operationId"] != id
                || result["committed"] != true
                || !result["mapping"].is_object()
                || !fmt::hash(s(&result, "packageHash")?)
                || ["notes", "history", "resources"]
                    .iter()
                    .any(|k| result[k].as_u64().is_none_or(|n| n > 100000))
            {
                return Err("恢复回执身份/结果字段不符，保持未知".into());
            }
            for (count, table) in [
                ("notes", "notes"),
                ("history", "note_versions"),
                ("resources", "asset_records"),
            ] {
                if result["mapping"][table].as_object().map(|m| m.len() as u64)
                    != result[count].as_u64()
                {
                    return Err("恢复回执数量与原映射不符，保持未知".into());
                }
            }
            maps::verify_receipt(p, &result).await?;
            crate::whiteboard_backup::verify(p, &result).await?;
            crate::navigation_backup::verify(p, &result).await?;
            let map = serde_json::to_string(&result["mapping"]).map_err(err)?;
            let notes: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM json_each(?,'$.notes') m JOIN notes n ON n.id=m.value",
            )
            .bind(&map)
            .fetch_one(p)
            .await
            .map_err(|_| "恢复文档实际结果不可读，保持未知")?;
            let assets:i64=sqlx::query_scalar("SELECT count(*) FROM json_each(?,'$.asset_records') m JOIN asset_records a ON a.id=m.value").bind(&map).fetch_one(p).await.map_err(|_|"恢复素材实际结果不可读，保持未知")?;
            let bindings:i64=sqlx::query_scalar("SELECT count(*) FROM document_backup_resources b JOIN asset_attachments x ON x.note_id=b.note_id AND x.asset_id=b.asset_id WHERE b.restore_operation_id=?").bind(id).fetch_one(p).await.map_err(|_|"恢复授权实际结果不可读，保持未知")?;
            if Some(notes as u64) != result["notes"].as_u64()
                || Some(assets as u64) != result["resources"].as_u64()
                || Some(bindings as usize)
                    != result["mapping"]["bindings"].as_object().map(|m| m.len())
            {
                return Err("恢复收据与现存文档/素材/授权结果不符，保持未知；不会重复恢复".into());
            }
            Ok(Some(result))
        }
        None => Ok(None),
    }
}
pub(super) async fn checked_receipt(p: &SqlitePool, intent: &Value) -> Result<Option<Value>, String> {
    let h = digest(&serde_json::to_vec(intent).map_err(err)?);
    let result = receipt(p, s(intent, "id")?, &h).await?;
    if let Some(r) = &result {
        if r["mapping"] != intent["mapping"] || r["packageHash"] != intent["packageHash"] {
            return Err("持久回执与固定包/映射不符，保持未知".into());
        }
    }
    Ok(result)
}
pub(super) fn fault(app: &tauri::AppHandle, point: &str) -> Result<(), String> {
    if !fixture(app) {
        return Ok(());
    }
    if let Ok(path) = std::env::var("MOSAICMIND_BACKUP_FAULT_FILE") {
        if fs::read_to_string(&path).ok().as_deref() == Some(point) {
            if point.ends_with("-pause") {
                fs::write(format!("{path}.ready"), point).map_err(err)?;
                for _ in 0..600 {
                    if fs::read_to_string(&path).ok().as_deref() != Some(point) {
                        return Ok(());
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }
                return Err("故障等待超时".into());
            }
            return Err(format!("T12 隔离故障：{point}"));
        }
    }
    Ok(())
}
pub(super) async fn commit(
    p: &SqlitePool,
    root: &Path,
    intent: &Value,
    source: &Value,
    app: Option<&tauri::AppHandle>,
) -> Result<Value, String> {
    let id = s(intent, "id")?;
    let request_hash = digest(&serde_json::to_vec(intent).map_err(err)?);
    if let Some(r) = checked_receipt(p, intent).await? {
        return Ok(r);
    }
    let m = &intent["mapping"];
    let mut v = remap(source, m)?;
    for (a, old) in v["tables"]["asset_records"]
        .as_array_mut()
        .ok_or("资源表无效")?
        .iter_mut()
        .zip(rows(source, "asset_records")?)
    {
        a["source"] = json!(format!(
            "mosaicmind-asset://{}",
            s(&intent["assets"][s(old, "id")?], "storage")?
        ));
    }
    let mut tx = p.begin_with("BEGIN IMMEDIATE").await.map_err(err)?;
    if let Some(r) = sqlx::query(
        "SELECT request_hash,result_json FROM document_backup_restores WHERE operation_id=?",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(err)?
    {
        if r.get::<String, _>("request_hash") != request_hash {
            return Err("同 ID 请求不符".into());
        }
        return fmt::json_limited(r.get::<String, _>("result_json").as_bytes());
    }
    let mut resource_pins = Vec::new();
    let _asset_pins = if rows(source, "asset_records")?.is_empty() {
        None
    } else {
        Some(crate::document_export::pin_directory(&root.join("assets"))?)
    };
    let mut result = json!({"operationId":id,"packageHash":intent["packageHash"],"notes":rows(&v,"notes")?.len(),"history":rows(&v,"note_versions")?.len(),"resources":rows(&v,"asset_records")?.len(),"mapping":m,"committed":true});
    if source["version"].as_u64().is_some_and(|n|n>=3) {
        result["mindmaps"] = json!(rows(&v, "mindmap_documents")?.len());
        result["mindmapHistory"] = json!(rows(&v, "mindmap_versions")?.len());
    }
    if source["version"].as_u64().is_some_and(|n|n>=4) { result["whiteboards"]=json!(rows(&v,"whiteboard_documents")?.len());result["whiteboardHistory"]=json!(rows(&v,"whiteboard_versions")?.len()); }
    if source["version"]==5 { result["bookmarks"]=json!(rows(&v,"navigation_bookmarks")?.len()); }
    sqlx::query("INSERT INTO document_backup_restores(operation_id,request_hash,package_hash,result_json) VALUES(?,?,?,?)").bind(id).bind(&request_hash).bind(s(intent,"packageHash")?).bind(serde_json::to_string(&result).map_err(err)?).execute(&mut *tx).await.map_err(err)?;
    for (table, cols) in maps::tables(&v)
        .iter()
        .filter(|(t, _)| !["bindings", "folders", "note_history_state"].contains(t))
    {
        // Folders must precede organization/assets; parents are inserted below before those tables.
        if *table == "notes" {
            let mut remaining = rows(&v, "folders")?.clone();
            let mut done = HashSet::new();
            while !remaining.is_empty() {
                let before = remaining.len();
                let mut next = vec![];
                for f in remaining {
                    if f["parent_id"].is_null() || done.contains(s(&f, "parent_id")?) {
                        insert(
                            &mut tx,
                            "folders",
                            TABLES.iter().find(|x| x.0 == "folders").unwrap().1,
                            &f,
                            "",
                        )
                        .await?;
                        done.insert(s(&f, "id")?.to_owned());
                    } else {
                        next.push(f);
                    }
                }
                if next.len() == before {
                    return Err("文件夹层级无法写入".into());
                }
                remaining = next;
            }
        }
        for (index, row) in rows(&v, table)?.iter().enumerate() {
            if *table == "asset_records" {
                let old = &rows(source, "asset_records")?[index];
                let info = &intent["assets"][s(old, "id")?];
                let storage = s(info, "storage")?;
                let path = root.join("assets").join(format!("{storage}.bin"));
                resource_pins.push(open(&path)?);
                verify_resource(
                    &path,
                    row["size_bytes"].as_u64().ok_or("长度错误")?,
                    s(row, "sha256")?,
                )?;
                if info["reuse"] == true {
                    let actual: Option<(String, String, i64, Option<String>)> = sqlx::query_as(
                        "SELECT id,source,size_bytes,deleted_at FROM asset_records WHERE sha256=?",
                    )
                    .bind(s(row, "sha256")?)
                    .fetch_optional(&mut *tx)
                    .await
                    .map_err(err)?;
                    if actual
                        != Some((
                            s(row, "id")?.into(),
                            s(row, "source")?.into(),
                            row["size_bytes"].as_i64().ok_or("长度错误")?,
                            None,
                        ))
                    {
                        return Err("目标去重素材在确认后变化，拒绝更换固定映射".into());
                    }
                    continue;
                }
            }
            let suffix = if *table == "note_versions" {
                "ON CONFLICT(note_id,revision) DO UPDATE SET id=excluded.id,title=excluded.title,content_json=excluded.content_json,plain_text=excluded.plain_text,created_at=excluded.created_at,content_hash=excluded.content_hash,snapshot_hash=excluded.snapshot_hash,hash_state=excluded.hash_state,reason=excluded.reason,operation_id=excluded.operation_id,protected_until=excluded.protected_until,restored_from=excluded.restored_from"
            } else {
                ""
            };
            insert(&mut tx, table, cols, row, suffix).await?;
        }
    }
    for row in rows(&v, "note_history_state")? {
        insert(
            &mut tx,
            "note_history_state",
            "note_id,epoch,removed",
            row,
            "ON CONFLICT(note_id) DO UPDATE SET epoch=excluded.epoch,removed=excluded.removed",
        )
        .await?;
    }
    let owned_assets: HashSet<&str> = intent["assets"]
        .as_object()
        .ok_or("缺少固定资源计划")?
        .values()
        .filter(|a| a["reuse"] == false)
        .map(|a| s(a, "id"))
        .collect::<Result<_, _>>()?;
    for b in rows(&v, "bindings")? {
        let mut b = b.clone();
        b["restore_operation_id"] = json!(id);
        b["owned_asset"] = json!(if owned_assets.contains(s(&b, "asset_id")?) {
            1
        } else {
            0
        });
        insert(
            &mut tx,
            "document_backup_resources",
            "id,note_id,asset_id,name,sha256,size,mime,kind,restore_operation_id,owned_asset",
            &b,
            "",
        )
        .await?;
    }
    for (old, new) in rows(source, "note_versions")?
        .iter()
        .zip(rows(&v, "note_versions")?)
    {
        let metadata = json!({"id":old["id"],"operationId":old["operation_id"],"restoredFrom":old["restored_from"],"contentHash":old["content_hash"],"snapshotHash":old["snapshot_hash"],"hashState":old["hash_state"]});
        sqlx::query("INSERT INTO document_backup_provenance(restore_operation_id,version_id,source_json) VALUES(?,?,?)").bind(id).bind(s(new,"id")?).bind(serde_json::to_string(&metadata).map_err(err)?).execute(&mut *tx).await.map_err(err)?;
    }
    maps::projections(&mut tx, &v).await?;
    if let Some(app) = app {
        fault(app, "before-commit")?;
        fault(app, "before-commit-pause")?;
    }
    tx.commit().await.map_err(err)?;
    if let Some(app) = app {
        fault(app, "after-commit-pause")?;
        fault(app, "after-commit")?;
    }
    checked_receipt(p, intent)
        .await?
        .ok_or("提交后收据缺失，保持未知".into())
}
