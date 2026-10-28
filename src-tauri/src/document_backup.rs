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
    json!({"id":id,"phase":job.phase,"format":if job.snapshot["legacy"]==true{"v1 旧笔记"}else if job.snapshot["version"]==3{"v3 笔记与导图资源包"}else{"v2 文档资源包"},"createdAt":job.snapshot["createdAt"],"mindmaps":count("mindmap_documents"),"mindmapHistory":count("mindmap_versions"),"backgrounds":maps::backgrounds(&job.snapshot),"notes":count("notes"),"history":count("note_versions"),"resources":count("asset_records"),"trash":rows(&job.snapshot,"notes").map_or(0,|a|a.iter().filter(|r|!r["deleted_at"].is_null()).count()),"bytes":bytes,"records":count("notes")+count("note_versions"),"external":external,"legacy":job.snapshot["legacy"],"packageHash":job.package_hash,"mapping":job.mapping,"result":job.result})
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
    let mut budget = 0usize;
    for (table, columns) in maps::tables(&v).iter().filter(|(t, _)| *t != "bindings") {
        let filter=match *table{
    "asset_records"=>" WHERE id IN (SELECT asset_id FROM asset_attachments)",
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
    if &magic == fmt::MAGIC || &magic == fmt::MAGIC_V3 {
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
fn write_new(path: &Path, bytes: &[u8]) -> Result<(u32, u64), String> {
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
fn publish_file(stage: &Path, target: &Path) -> Result<(), String> {
    fs::hard_link(stage, target)
        .map_err(|_| "不覆盖发布失败：名称已存在或文件系统不支持".to_owned())?;
    open(target)?;
    Ok(())
}
fn archive_write(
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
fn validate_bound_bytes(v: &Value, a: &Value, path: &Path) -> Result<(), String> {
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
fn archive_owned(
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
fn archive(
    path: &Path,
    v: &Value,
    source: Option<&mut File>,
    asset_root: &Path,
    cancel: &AtomicBool,
) -> Result<String, String> {
    archive_owned(path, v, source, asset_root, cancel).0
}
fn attempt_file(dir: &Path, suffix: &str) -> PathBuf {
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
fn clean_attempt(path: &Path, identity: Option<(u32, u64)>) {
    if let Some(id) = identity {
        let _ = crate::document_export::remove_owned(path, id);
    }
}
fn write_package(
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
fn remap(v: &Value, mapping: &Value) -> Result<Value, String> {
    let mut result = v.clone();
    for (table, _) in maps::tables(v).iter() {
        if table.starts_with("mindmap_") {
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
async fn receipt(p: &SqlitePool, id: &str, request_hash: &str) -> Result<Option<Value>, String> {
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
                if result.get("mindmaps").is_some() {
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
async fn checked_receipt(p: &SqlitePool, intent: &Value) -> Result<Option<Value>, String> {
    let h = digest(&serde_json::to_vec(intent).map_err(err)?);
    let result = receipt(p, s(intent, "id")?, &h).await?;
    if let Some(r) = &result {
        if r["mapping"] != intent["mapping"] || r["packageHash"] != intent["packageHash"] {
            return Err("持久回执与固定包/映射不符，保持未知".into());
        }
    }
    Ok(result)
}
fn fault(app: &tauri::AppHandle, point: &str) -> Result<(), String> {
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
async fn commit(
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
    if source["version"] == 3 {
        result["mindmaps"] = json!(rows(&v, "mindmap_documents")?.len());
        result["mindmapHistory"] = json!(rows(&v, "mindmap_versions")?.len());
    }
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
fn intent_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(format!("{id}.intent"))
}
fn publish_intent(dir: &Path, id: &str, intent: &Value) -> Result<(), String> {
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
fn load_intent(dir: &Path, id: &str, app_id: &str) -> Result<Value, String> {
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
async fn guard_new_task(p: &SqlitePool, dir: &Path, id: &str, app_id: &str) -> Result<(), String> {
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
fn restore_files(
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
