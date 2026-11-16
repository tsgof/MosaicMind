//! T12 document snapshots and independent copies, through the existing SQL plugin pool.
use crate::document_backup_format as fmt;
use crate::document_backup_mindmap as maps;
use fmt::{content, digest, rows, s, TABLES};
use serde_json::{json, Value};
use sqlx::{Row, SqlitePool};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File, OpenOptions},
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
};
use tauri::{Emitter, Manager};
#[derive(Default)]
pub struct DocumentBackups {
    jobs: tauri::async_runtime::Mutex<HashMap<String, Job>>,
    cancel: Mutex<HashMap<String, Arc<AtomicBool>>>,
}
struct Job {
    snapshot: Value,
    source: Option<File>,
    mode: String,
    phase: String,
    package_hash: String,
    mapping: Value,
    assets: Value,
    checked: HashSet<usize>,
    result: Value,
    cancel: Arc<AtomicBool>,
}
fn err(e: impl std::fmt::Display) -> String {
    format!("文档备份：{e}")
}
async fn pool(app: &tauri::AppHandle, window: &tauri::WebviewWindow) -> Result<SqlitePool, String> {
    if window.label() != "main" {
        return Err("仅主窗口可访问备份".into());
    }
    let instances = app.state::<tauri_plugin_sql::DbInstances>();
    let dbs = instances.0.read().await;
    let Some(tauri_plugin_sql::DbPool::Sqlite(p)) = dbs.get("sqlite:mosaicmind.db") else {
        return Err("备份数据库暂不可读".into());
    };
    Ok(p.clone())
}
fn private(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let root = app.path().app_data_dir().map_err(err)?;
    let _root_pins = crate::document_export::pin_directory(&root)?;
    let path = root.join("backups-v2");
    fs::create_dir_all(&path).map_err(err)?;
    crate::document_export::pin_directory(&path)?;
    Ok(fs::canonicalize(path).map_err(err)?)
}
fn cancel_check(job: &Job) -> Result<(), String> {
    if job.cancel.load(Ordering::SeqCst) {
        Err("任务已取消；已提交结果仍保留".into())
    } else {
        Ok(())
    }
}
pub(crate) fn uuid(id: &str, kind: &str, key: &str) -> String {
    let mut h =
        digest(format!("mosaicmind.backup-map.v1\0{id}\0{kind}\0{key}").as_bytes()).into_bytes();
    h[12] = b'5';
    h[16] = b'a';
    let h = String::from_utf8(h).unwrap_or_default();
    format!(
        "{}-{}-{}-{}-{}",
        &h[..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..32]
    )
}
fn mapped<'a>(mapping: &'a Value, kind: &str, id: &str) -> Result<&'a str, String> {
    mapping[kind][id]
        .as_str()
        .ok_or(format!("缺少 {kind} ID 映射"))
}
fn summary(id: &str, job: &Job) -> Value {
    let count = |t| rows(&job.snapshot, t).map_or(0, Vec::len);
    let bytes = serde_json::to_vec(&job.snapshot).map_or(0, |b| b.len() as u64)
        + rows(&job.snapshot, "asset_records").map_or(0, |a| {
            a.iter()
                .map(|r| r["size_bytes"].as_u64().unwrap_or(0))
                .sum::<u64>()
        });
    let external = job.snapshot["targets"].as_object().map_or(0, |m| {
        m.values()
            .filter_map(Value::as_array)
            .flatten()
            .filter(|t| {
                t["url"]
                    .as_str()
                    .is_some_and(|u| !u.starts_with("mosaicmind-resource:") && !u.starts_with('#'))
            })
            .count()
    });
    json!({"id":id,"phase":job.phase,"format":if job.snapshot["legacy"]==true{"v1 旧笔记"}else if job.snapshot["version"]==5{"v5 文档、白板与书签资源包"}else if job.snapshot["version"]==4{"v4 笔记、导图与白板资源包"}else if job.snapshot["version"]==3{"v3 笔记与导图资源包"}else{"v2 文档资源包"},"createdAt":job.snapshot["createdAt"],"bookmarks":count("navigation_bookmarks"),"whiteboards":count("whiteboard_documents"),"whiteboardHistory":count("whiteboard_versions"),"mindmaps":count("mindmap_documents"),"mindmapHistory":count("mindmap_versions"),"backgrounds":maps::backgrounds(&job.snapshot),"notes":count("notes"),"history":count("note_versions"),"resources":count("asset_records"),"trash":rows(&job.snapshot,"notes").map_or(0,|a|a.iter().filter(|r|!r["deleted_at"].is_null()).count()),"bytes":bytes,"records":count("notes")+count("note_versions"),"external":external,"legacy":job.snapshot["legacy"],"packageHash":job.package_hash,"mapping":job.mapping,"result":job.result})
}
pub(crate) async fn snapshot(p: &SqlitePool) -> Result<Value, String> {
    let mut tx = p.begin().await.map_err(err)?;
    let now: String = sqlx::query_scalar("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now')")
        .fetch_one(&mut *tx)
        .await
        .map_err(err)?;
    // The first database read pins one SQLite read transaction, including committed WAL pages.
    let _: i64 = sqlx::query_scalar("SELECT count(*) FROM notes")
        .fetch_one(&mut *tx)
        .await
        .map_err(err)?;
    let mut v = maps::new_snapshot(&now);
    crate::whiteboard_backup::extend(&mut v);
    crate::navigation_backup::extend(&mut v);
    let mut budget = 0usize;
    for (table, columns) in maps::tables(&v).iter().filter(|(t, _)| *t != "bindings") {
        let filter=match *table{
    "asset_records"=>" WHERE id IN (SELECT asset_id FROM asset_attachments UNION SELECT asset_id FROM whiteboard_resources)",
    "tags"=>" WHERE id IN (SELECT tag_id FROM note_tags UNION SELECT tag_id FROM note_tag_links)",_=>""};
        let fields = columns
            .split(',')
            .map(|c| format!("'{c}',{c}"))
            .collect::<Vec<_>>()
            .join(",");
        let query =
            format!("SELECT json_object({fields}) AS record FROM {table}{filter} ORDER BY 1");
        // Count/aggregate bound precedes collection, inside the SAME transaction.
        let (count, size): (i64, i64) = sqlx::query_as(&format!(
            "SELECT count(*),coalesce(sum(length(CAST(record AS BLOB))),0) FROM ({query})"
        ))
        .fetch_one(&mut *tx)
        .await
        .map_err(err)?;
        if count > 50000 || size < 0 || size as usize + budget > fmt::META_LIMIT as usize {
            return Err(format!(
                "快照 {table} 超过条数/64 MiB 元数据上限；源库未改动"
            ));
        }
        budget += size as usize;
        let records: Vec<String> = sqlx::query_scalar(&query)
            .fetch_all(&mut *tx)
            .await
            .map_err(err)?;
        v["tables"][table] = Value::Array(
            records
                .iter()
                .map(|r| fmt::json_limited(r.as_bytes()))
                .collect::<Result<_, _>>()?,
        );
    }
    let query="SELECT json_object('id',b.id,'note_id',b.note_id,'asset_id',b.asset_id,'name',b.name,'sha256',b.sha256,'size',b.size,'mime',b.mime,'kind',b.kind) FROM document_resource_bindings b ORDER BY 1";
    let bindings: Vec<String> = sqlx::query_scalar(&format!("{query} LIMIT 50001"))
        .fetch_all(&mut *tx)
        .await
        .map_err(err)?;
    v["tables"]["bindings"] = Value::Array(
        bindings
            .iter()
            .map(|r| fmt::json_limited(r.as_bytes()))
            .collect::<Result<_, _>>()?,
    );
    tx.commit().await.map_err(err)?;
    fmt::validate(&v)?;
    if serde_json::to_vec(&v).map_err(err)?.len() as u64 > fmt::META_LIMIT {
        return Err("快照清单超过 64 MiB".into());
    }
    Ok(v)
}
fn open(path: &Path) -> Result<File, String> {
    let path = crate::document_files::validate_file_path(path)?;
    let f = crate::document_files::open_selected(&path)?;
    #[cfg(windows)]
    if crate::document_files::handle_path(&f)? != path {
        return Err("备份授权文件被替换".into());
    }
    Ok(f)
}
fn verify_resource(path: &Path, size: u64, hash: &str) -> Result<(), String> {
    let mut f = open(path)?;
    if f.metadata().map_err(err)?.len() != size
        || fmt::copy_bytes(&mut f, &mut std::io::sink(), size)? != hash
    {
        return Err("受管资源实际字节/长度/SHA-256 不符".into());
    }
    Ok(())
}
async fn plan(p: &SqlitePool, root: &Path, id: &str, v: &Value) -> Result<(Value, Value), String> {
    let mut mapping = json!({});
    for (table, cols) in maps::tables(v).iter() {
        if cols.starts_with("id,") && *table != "bindings" {
            let mut map = serde_json::Map::new();
            for r in rows(v, table)? {
                let source = s(r, "id")?;
                map.insert(source.into(), json!(uuid(id, table, source)));
            }
            mapping[table] = Value::Object(map);
        }
    }
    maps::plan(v, id, &mut mapping)?;
    if v["version"].as_u64().is_some_and(|n|n>=4) { mapping["whiteboard_bindings"]=json!({});for r in rows(v,"whiteboard_resources")?{let key=format!("{}:{}",s(r,"document_id")?,s(r,"id")?);mapping["whiteboard_bindings"][&key]=json!(uuid(id,"whiteboard_bindings",&key));} }
    mapping["bindings"] = json!({});
    for b in rows(v, "bindings")? {
        let key = format!("{}:{}", s(b, "note_id")?, s(b, "id")?);
        mapping["bindings"][&key] = json!(uuid(id, "bindings", &key));
    }
    let mut assets = json!({});
    for a in rows(v, "asset_records")? {
        let old = s(a, "id")?;
        let existing: Option<(String, String, i64, Option<String>)> = sqlx::query_as(
            "SELECT id,source,size_bytes,deleted_at FROM asset_records WHERE sha256=?",
        )
        .bind(s(a, "sha256")?)
        .fetch_optional(p)
        .await
        .map_err(err)?;
        let info = if let Some((target, source, size, deleted)) = existing {
            if deleted.is_some() || size != a["size_bytes"].as_i64().ok_or("资源大小无效")? {
                return Err("目标同哈希素材无法安全复用".into());
            }
            let storage = source
                .strip_prefix("mosaicmind-asset://")
                .ok_or("目标素材不是受管文件")?;
            crate::resource_files::valid_id(storage)?;
            verify_resource(
                &root.join("assets").join(format!("{storage}.bin")),
                size as u64,
                s(a, "sha256")?,
            )?;
            json!({"id":target,"storage":storage,"reuse":true})
        } else {
            json!({"id":mapped(&mapping,"asset_records",old)?,"storage":uuid(id,"storage",old),"reuse":false})
        };
        mapping["asset_records"][old] = info["id"].clone();
        assets[old] = info;
    }
    Ok((mapping, assets))
}
fn legacy(file: &mut File) -> Result<(Value, String), String> {
    file.seek(SeekFrom::Start(0)).map_err(err)?;
    let size = file.metadata().map_err(err)?.len();
    if size > 32 * 1024 * 1024 {
        return Err("旧 v1 备份超过 32 MiB".into());
    }
    let mut bytes = Vec::with_capacity(size as usize);
    file.take(32 * 1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(err)?;
    let env = fmt::json_limited(&bytes)?;
    fmt::exact(&env, "payload,sha256")?;
    let payload = s(&env, "payload")?;
    if digest(payload.as_bytes()) != s(&env, "sha256")? {
        return Err("旧 v1 校验和不符".into());
    }
    let old = fmt::json_limited(payload.as_bytes())?;
    fmt::exact(&old, "format,version,createdAt,notes")?;
    if old["format"] != "mosaicmind-notes" || old["version"] != 1 {
        return Err("未知旧备份版本".into());
    }
    let mut v = fmt::new_snapshot(s(&old, "createdAt")?);
    v["legacy"] = json!(true);
    let mut notes = vec![];
    let mut history = vec![];
    let mut states = vec![];
    for n in old["notes"].as_array().ok_or("旧备份 notes 无效")? {
        fmt::exact(
            n,
            "id,title,document,plainText,createdAt,updatedAt,deletedAt,revision",
        )?;
        let raw = serde_json::to_string(&n["document"]).map_err(err)?;
        let c = content(&raw)?;
        if c["type"] != "doc" {
            return Err("v1 只支持旧富文本".into());
        }
        let id = s(n, "id")?;
        let h = uuid(id, "legacy-history", id);
        notes.push(json!({"id":id,"project_id":null,"title":n["title"],"content_json":raw,"plain_text":n["plainText"],"created_at":n["createdAt"],"updated_at":n["updatedAt"],"deleted_at":n["deletedAt"],"revision":n["revision"]}));
        history.push(json!({"id":h,"note_id":id,"revision":n["revision"],"title":n["title"],"content_json":raw,"plain_text":n["plainText"],"created_at":n["updatedAt"],"content_hash":null,"snapshot_hash":null,"hash_state":"pending-v1","reason":"v1_current_only","operation_id":null,"protected_until":null,"restored_from":null}));
        states.push(json!({"note_id":id,"epoch":0,"removed":0}));
        v["targets"][format!("notes:{id}")] = json!([]);
        v["targets"][format!("note_versions:{h}")] = json!([]);
    }
    v["tables"]["notes"] = json!(notes);
    v["tables"]["note_versions"] = json!(history);
    v["tables"]["note_history_state"] = json!(states);
    fmt::validate(&v)?;
    Ok((v, digest(&bytes)))
}
fn selected(file: &mut File) -> Result<(Value, String), String> {
    let mut magic = [0; 8];
    file.read_exact(&mut magic).map_err(err)?;
    file.seek(SeekFrom::Start(0)).map_err(err)?;
    if &magic == fmt::MAGIC || &magic == fmt::MAGIC_V3 || &magic == fmt::MAGIC_V4 || &magic == fmt::MAGIC_V5 {
        fmt::verify_archive(file)
    } else {
        legacy(file)
    }
}
fn fixture(app: &tauri::AppHandle) -> bool {
    app.config()
        .identifier
        .starts_with("com.mosaicmind.releasesmoke.markdown20261018.t12.")
}
#[tauri::command]
pub async fn begin_document_backup(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    id: String,
    mode: String,
    state: tauri::State<'_, DocumentBackups>,
) -> Result<Option<Value>, String> {
    crate::resource_files::valid_id(&id)?;
    if !["create", "restore"].contains(&mode.as_str()) {
        return Err("备份模式无效".into());
    }
    let p = pool(&app, &window).await?;
    let mut jobs = state.jobs.lock().await;
    if let Some(j) = jobs.get(&id) {
        if j.mode != mode {
            return Err("操作 ID 已绑定不同请求".into());
        }
        return Ok(Some(summary(&id, j)));
    }
    if jobs.len() >= 4 {
        return Err("请先关闭已结束的备份结果".into());
    }
    guard_new_task(&p, &private(&app)?, &id, &app.config().identifier).await?;
    let (v, source, hash) = if mode == "create" {
        let v = snapshot(&p).await?;
        fault(&app, "after-snapshot-pause")?;
        (v, None, String::new())
    } else {
        let test = fixture(&app);
        let path = tauri::async_runtime::spawn_blocking(move || {
            if test {
                if let Ok(f) = std::env::var("MOSAICMIND_BACKUP_PICK_FIXTURE") {
                    let bytes = crate::resource_files::read_bounded(Path::new(&f), 65536)?;
                    return serde_json::from_slice::<Option<String>>(&bytes)
                        .map(|p| p.map(PathBuf::from))
                        .map_err(err);
                }
            }
            #[cfg(windows)]
            {
                let paths = crate::document_files::native_pick_files(
                    "MosaicMind 备份\0*.mosaicmind-backup;*.json\0所有文件\0*.*\0\0",
                    "预检备份（确认前不写目标数据库）\0",
                    1,
                )?;
                Ok(paths.into_iter().next())
            }
            #[cfg(not(windows))]
            {
                Err("备份选择暂支持 Windows".into())
            }
        })
        .await
        .map_err(err)??;
        let Some(path) = path else {
            return Ok(None);
        };
        let mut f = open(&path)?;
        let (v, h) = selected(&mut f)?;
        (v, Some(f), h)
    };
    let root = app.path().app_data_dir().map_err(err)?;
    let (mapping, assets) = if mode == "restore" {
        plan(&p, &root, &id, &v).await?
    } else {
        (json!({}), json!({}))
    };
    if mode == "restore" {
        // Mapping can increase UTF-8 bytes; reject that budget before confirmation/files/transaction.
        fmt::validate(&remap(&v, &mapping)?)?;
    }
    let cancel = Arc::new(AtomicBool::new(false));
    state
        .cancel
        .lock()
        .map_err(err)?
        .insert(id.clone(), cancel.clone());
    let j = Job {
        snapshot: v,
        source,
        mode,
        phase: "checking".into(),
        package_hash: hash,
        mapping,
        assets,
        checked: HashSet::new(),
        result: Value::Null,
        cancel,
    };
    let result = summary(&id, &j);
    jobs.insert(id, j);
    Ok(Some(result))
}
#[tauri::command]
pub async fn document_backup_record(
    window: tauri::WebviewWindow,
    id: String,
    index: usize,
    targets: Option<Value>,
    state: tauri::State<'_, DocumentBackups>,
) -> Result<Value, String> {
    if window.label() != "main" {
        return Err("仅主窗口可校验正文".into());
    }
    let mut jobs = state.jobs.lock().await;
    let j = jobs.get_mut(&id).ok_or("备份任务不存在")?;
    cancel_check(j)?;
    let records = fmt::records(&j.snapshot);
    let (table, r) = records.get(index).copied().ok_or("正文序号无效")?;
    let raw = s(r, "content_json")?.to_owned();
    let key = format!("{table}:{}", s(r, "id")?);
    let note = if table == "notes" {
        r["id"].clone()
    } else {
        r["note_id"].clone()
    };
    if let Some(t) = targets {
        if j.mode == "restore" && j.snapshot["targets"][&key] != t {
            return Err("包内引用区间与当前生产 AST 解析不一致，拒绝恢复".into());
        }
        j.snapshot["targets"][&key] = t;
        fmt::validate_targets(&j.snapshot, false)?;
        j.checked.insert(index);
        Ok(json!({"checked":index}))
    } else {
        Ok(json!({"raw":raw,"key":key,"noteId":note}))
    }
}
#[path = "document_backup_archive.rs"]
mod archive;
pub use archive::*;
#[path = "document_backup_restore_data.rs"]
mod restore_data;
use restore_data::*;
#[path = "document_backup_restore_intent.rs"]
mod restore_intent;
pub use restore_intent::*;
#[tauri::command]
pub fn cancel_document_backup(
    window: tauri::WebviewWindow,
    id: String,
    state: tauri::State<'_, DocumentBackups>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("仅主窗口可取消".into());
    }
    if let Some(cancel) = state.cancel.lock().map_err(err)?.get(&id) {
        cancel.store(true, Ordering::SeqCst);
    }
    Ok(())
}
#[tauri::command]
pub async fn release_document_backup(
    window: tauri::WebviewWindow,
    id: String,
    state: tauri::State<'_, DocumentBackups>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("仅主窗口可释放授权".into());
    }
    state.jobs.lock().await.remove(&id);
    state.cancel.lock().map_err(err)?.remove(&id);
    Ok(())
}

#[cfg(test)]
#[path = "document_backup_tests.rs"]
mod tests;
