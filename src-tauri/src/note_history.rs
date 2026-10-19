//! Bounded history and receipt maintenance. No resource paths are accepted or deleted.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{Row, SqlitePool};
use std::{fs, path::Path};
use tauri::Manager;

pub(crate) fn framed(domain: &str, fields: &[&str]) -> String {
    let mut h = Sha256::new();
    for s in std::iter::once(domain).chain(fields.iter().copied()) {
        h.update((s.len() as u32).to_be_bytes());
        h.update(s.as_bytes());
    }
    format!("{:x}", h.finalize())
}
fn markdown(raw: &str) -> bool {
    let Ok(v) = serde_json::from_str::<Value>(raw) else {
        return false;
    };
    let Some(o) = v.as_object() else {
        return false;
    };
    let Some(f) = v["textFormat"].as_object() else {
        return false;
    };
    o.len() == 4
        && f.len() == 3
        && v["format"] == "markdown"
        && v["schemaVersion"] == 1
        && v["source"].is_string()
        && v["textFormat"]["encoding"] == "utf-8"
        && v["textFormat"]["bom"].is_boolean()
        && ["lf", "crlf"].contains(&v["textFormat"]["eol"].as_str().unwrap_or(""))
}
async fn pool(app: &tauri::AppHandle, window: &tauri::WebviewWindow) -> Result<SqlitePool, String> {
    if window.label() != "main" {
        return Err("仅主窗口可维护历史".into());
    }
    let instances = app.state::<tauri_plugin_sql::DbInstances>();
    let dbs = instances.0.read().await;
    let Some(tauri_plugin_sql::DbPool::Sqlite(p)) = dbs.get("sqlite:mosaicmind.db") else {
        return Err("历史数据库暂不可读".into());
    };
    Ok(p.clone())
}
async fn guard(root: std::path::PathBuf) -> Result<(fs::File, Vec<Value>), String> {
    tauri::async_runtime::spawn_blocking(move || crate::draft_recovery::history_guard(&root))
        .await
        .map_err(|_| "无法核实草稿保护集合".to_string())?
}
#[tauri::command]
pub async fn acknowledge_history_operation(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    record: Value,
    intent: Value,
) -> Result<(), String> {
    let p = pool(&app, &window).await?;
    let root = app.path().app_data_dir().map_err(|_| "私有目录不可用")?;
    acknowledge(&p, &root, record, intent).await
}
async fn acknowledge(
    p: &SqlitePool,
    root: &Path,
    record: Value,
    intent: Value,
) -> Result<(), String> {
    crate::draft_recovery::validate_history_record(&record)?;
    let (_lock, records) = guard(root.join("drafts-v1")).await?;
    let latest = records
        .iter()
        .filter(|r| r["sessionId"] == record["sessionId"])
        .max_by_key(|r| r["generation"].as_u64());
    if latest != Some(&record)
        || !record["pending"].is_null()
        || intent["id"] != record["noteId"]
        || intent["version"]
            .as_u64()
            .is_none_or(|v| v > record["committedVersion"].as_u64().unwrap_or(0))
    {
        return Err("确认检查点尚不可核实；保留完整收据".into());
    }
    let operation = intent["operationId"].as_str().ok_or("操作 ID 无效")?;
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT request_json,result_json FROM note_operations WHERE operation_id=?")
            .bind(operation)
            .fetch_optional(p)
            .await
            .map_err(|_| "无法读取原收据")?;
    let Some((request, result)) = row else {
        return Err("原收据缺失".into());
    };
    let req: Value = serde_json::from_str(&request).map_err(|_| "原请求损坏")?;
    let res: Value = serde_json::from_str(&result).map_err(|_| "原结果损坏")?;
    let content: Value = serde_json::from_str(req["content"].as_str().ok_or("正文请求无效")?)
        .map_err(|_| "正文损坏")?;
    if req["kind"] != "save"
        || req["id"] != intent["id"]
        || req["revision"] != intent["revision"]
        || req["title"] != intent["draft"]["title"]
        || content != intent["draft"]["content"]
        || req["historyRestore"] != intent["historyRestore"]
        || res["id"] != record["noteId"]
        || res["title"] != req["title"]
        || res["content_json"] != req["content"]
        || res["plain_text"] != req["text"]
        || res["created_at"] != record["createdAt"]
        || res["project_id"] != record["projectId"]
        || res["revision"].as_u64() != intent["revision"].as_u64().map(|n| n + 1)
        || res["revision"]
            .as_u64()
            .is_none_or(|n| n > record["baseRevision"].as_u64().unwrap_or(0))
    {
        return Err("原请求/结果/确认检查点不匹配".into());
    }
    sqlx::query("INSERT INTO note_operation_acknowledgements(operation_id,acknowledged_at) VALUES(?,strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(operation_id) DO NOTHING")
      .bind(operation).execute(p).await.map_err(|_|"持久确认失败，原收据保留")?;
    Ok(())
}

pub(crate) async fn maintain(
    p: &SqlitePool,
    root: &Path,
    note: &str,
    fault: &str,
) -> Result<Value, String> {
    crate::resource_files::valid_id(note)?;
    let protection = guard(root.join("drafts-v1")).await;
    let (held, records, blocked) = match protection {
        Ok((lock, r)) => (Some(lock), r, None),
        Err(e) => (None, vec![], Some(e)),
    };
    let _held = held;
    let mut tx = p
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(|_| "历史维护暂不可用，请重试；未报告清理成功")?;
    let mut deleted = 0;
    let mut compacted = 0;
    let mut protected = 0;
    if blocked.is_none() {
        // Bounded validation/backfill of OLD records. Only supported exact Markdown is backfilled
        // natively; TipTap uses the existing frontend codec on explicit detail load. Never rewrite JSON.
        let pending=sqlx::query("SELECT id,title,content_json FROM note_versions WHERE note_id=? AND hash_state='pending-v1' ORDER BY revision LIMIT 50").bind(note).fetch_all(&mut *tx).await.map_err(|_|"历史回填读取失败")?;
        for row in pending {
            let id: String = row.get(0);
            let title: String = row.get(1);
            let raw: String = row.get(2);
            if markdown(&raw) {
                sqlx::query("UPDATE note_versions SET content_hash=?,snapshot_hash=?,hash_state='verified-v1' WHERE id=? AND content_json=?").bind(framed("mosaicmind.content-json.v1",&[&raw])).bind(framed("mosaicmind.snapshot.v1",&[&title,&raw])).bind(id).bind(raw).execute(&mut *tx).await.map_err(|_|"历史回填失败")?;
            }
        }
        let range=sqlx::query("SELECT count(*),coalesce(sum(length(CAST(content_json AS BLOB))+length(CAST(plain_text AS BLOB))+length(CAST(title AS BLOB))),0) FROM note_versions WHERE note_id=?").bind(note).fetch_one(&mut *tx).await.map_err(|_|"无法核实历史预算")?;
        let over = range.get::<i64, _>(0) > 200 || range.get::<i64, _>(1) > 32 * 1024 * 1024;
        let candidates=sqlx::query("SELECT v.id,v.revision,v.title,v.content_json,v.content_hash,v.snapshot_hash FROM note_versions v JOIN notes n ON n.id=v.note_id WHERE v.note_id=? AND v.revision!=n.revision AND v.revision NOT IN(SELECT revision FROM note_versions WHERE note_id=? ORDER BY revision DESC LIMIT 20) AND v.created_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') AND (v.protected_until IS NULL OR v.protected_until<strftime('%Y-%m-%dT%H:%M:%fZ','now')) AND v.hash_state='verified-v1' AND (? OR v.created_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days') OR EXISTS(SELECT 1 FROM note_versions newer WHERE newer.note_id=v.note_id AND newer.revision>v.revision AND substr(newer.created_at,1,CASE WHEN v.created_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days') THEN 10 ELSE 13 END)=substr(v.created_at,1,CASE WHEN v.created_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days') THEN 10 ELSE 13 END))) ORDER BY v.revision LIMIT 50")
        .bind(note).bind(note).bind(if over {1}else{0}).fetch_all(&mut *tx).await.map_err(|_|"无法选择历史维护批次")?;
        for row in candidates {
            let id: String = row.get(0);
            let revision: i64 = row.get(1);
            let title: String = row.get(2);
            let raw: String = row.get(3);
            let hash: Option<String> = row.get(4);
            let snapshot: Option<String> = row.get(5);
            let relied = records.iter().any(|r| {
                r["noteId"] == note
                    && (r["baseRevision"].as_i64() == Some(revision)
                        || r["pending"]["revision"]
                            .as_i64()
                            .is_some_and(|n| n == revision || n + 1 == revision)
                        || r["pending"]["historyRestore"]["versionId"] == id)
            });
            if !markdown(&raw)
                || relied
                || hash.as_deref() != Some(&framed("mosaicmind.content-json.v1", &[&raw]))
                || snapshot.as_deref() != Some(&framed("mosaicmind.snapshot.v1", &[&title, &raw]))
            {
                protected += 1;
                continue;
            }
            deleted+=sqlx::query("DELETE FROM note_versions WHERE id=? AND note_id=? AND revision!=coalesce((SELECT revision FROM notes WHERE id=?),-1)").bind(id).bind(note).bind(note).execute(&mut *tx).await.map_err(|_|"历史删除失败，事务将回滚")?.rows_affected();
        }
        // Only explicit durable acknowledgements, older than 30 days, may be compacted. Recovery
        // copy/create/import/delete/legacy/unknown receipts are never candidates. The file lock spans
        // this scan and commit, so new intents cannot appear in between; tombstones reject late IDs.
        let receipts=sqlx::query("SELECT o.operation_id,o.request_json FROM note_operations o JOIN note_operation_acknowledgements a ON a.operation_id=o.operation_id WHERE json_extract(o.request_json,'$.kind')='save' AND json_extract(o.request_json,'$.id')=? AND a.acknowledged_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days') ORDER BY a.acknowledged_at,o.operation_id LIMIT 50").bind(note).fetch_all(&mut *tx).await.map_err(|_|"无法读取已确认收据")?;
        for row in receipts {
            let op: String = row.get(0);
            let raw: String = row.get(1);
            if records.iter().any(|r| r["pending"]["operationId"] == op) {
                protected += 1;
                continue;
            }
            sqlx::query("INSERT INTO note_operation_tombstones(operation_id,request_hash,hash_version,expired_at) VALUES(?,?,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(&op).bind(framed("mosaicmind.operation.v1",&[&raw])).execute(&mut *tx).await.map_err(|_|"收据压缩失败")?;
            sqlx::query("DELETE FROM note_operation_acknowledgements WHERE operation_id=?")
                .bind(&op)
                .execute(&mut *tx)
                .await
                .map_err(|_| "确认记录压缩失败")?;
            compacted += sqlx::query("DELETE FROM note_operations WHERE operation_id=?")
                .bind(op)
                .execute(&mut *tx)
                .await
                .map_err(|_| "收据压缩失败")?
                .rows_affected();
        }
    }
    if fault == "hold-before-commit" {
        fs::write(
            root.join("history-maintenance-test-ready"),
            json!({"deleted":deleted,"compacted":compacted,"pid":std::process::id()}).to_string(),
        )
        .map_err(|_| "测试标记写入失败")?;
        tauri::async_runtime::spawn_blocking(|| {
            std::thread::sleep(std::time::Duration::from_secs(30))
        })
        .await
        .map_err(|_| "测试等待失败")?;
    }
    if fault == "before-commit" {
        tx.rollback().await.map_err(|_| "维护回滚失败")?;
        return Err("测试故障：维护事务回滚，未提交删除".into());
    }
    tx.commit()
        .await
        .map_err(|_| "维护结果未确认；请重新读取实际占用")?;
    if fault == "after-commit" {
        return Err("测试故障：维护已提交但响应丢失；请重新核对实际范围".into());
    }
    let (rules_protected,):(i64,)=sqlx::query_as("SELECT count(*) FROM note_versions WHERE note_id=? AND (revision=(SELECT revision FROM notes WHERE id=?) OR revision IN(SELECT revision FROM note_versions WHERE note_id=? ORDER BY revision DESC LIMIT 20) OR created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') OR protected_until>=strftime('%Y-%m-%dT%H:%M:%fZ','now'))").bind(note).bind(note).bind(note).fetch_one(p).await.map_err(|_|"无法核对保护数量")?;
    let (unverified,): (i64,) = sqlx::query_as(
        "SELECT count(*) FROM note_versions WHERE note_id=? AND hash_state!='verified-v1'",
    )
    .bind(note)
    .fetch_one(p)
    .await
    .map_err(|_| "无法核对未验证历史")?;
    let rows=sqlx::query("SELECT s.epoch,s.removed,count(v.id) AS total,min(v.revision) AS oldest,max(v.revision) AS newest,coalesce(sum(length(CAST(v.content_json AS BLOB))+length(CAST(v.plain_text AS BLOB))+length(CAST(v.title AS BLOB))),0) AS bytes FROM note_history_state s LEFT JOIN note_versions v ON v.note_id=s.note_id WHERE s.note_id=? GROUP BY s.note_id").bind(note).fetch_optional(p).await.map_err(|_|"维护后范围不可读，结果待确认")?;
    let range=rows.map(|r|json!({"epoch":r.get::<i64,_>(0),"removed":r.get::<i64,_>(1),"count":r.get::<i64,_>(2),"oldest":r.get::<Option<i64>,_>(3),"newest":r.get::<Option<i64>,_>(4),"bytes":r.get::<i64,_>(5)})).unwrap_or(json!({"epoch":0,"removed":0,"count":0,"oldest":null,"newest":null,"bytes":0}));
    let counts=sqlx::query("SELECT count(*),coalesce(sum(length(CAST(request_json AS BLOB))+coalesce(length(CAST(result_json AS BLOB)),0)),0),sum(CASE WHEN json_extract(request_json,'$.kind')='save' AND NOT EXISTS(SELECT 1 FROM note_operation_acknowledgements a WHERE a.operation_id=note_operations.operation_id) THEN 1 ELSE 0 END),sum(CASE WHEN json_extract(request_json,'$.kind') IS NOT 'save' THEN 1 ELSE 0 END) FROM note_operations").fetch_one(p).await.map_err(|_|"收据占用不可读")?;
    let (tombstones,): (i64,) = sqlx::query_as("SELECT count(*) FROM note_operation_tombstones")
        .fetch_one(p)
        .await
        .map_err(|_| "拒绝记录不可读")?;
    let size = |name: &str| match fs::metadata(root.join(name)) {
        Ok(m) => Some(m.len()),
        Err(e) if name.ends_with("-wal") && e.kind() == std::io::ErrorKind::NotFound => Some(0),
        Err(_) => None,
    };
    Ok(
        json!({"deleted":deleted,"compacted":compacted,"overBudget":range["count"].as_i64().unwrap_or(0)>200||range["bytes"].as_i64().unwrap_or(0)>32*1024*1024,"range":range,"protected":rules_protected,"dependentOrInvalidSkipped":protected,"unverified":unverified,
      "receipts":counts.get::<i64,_>(0),"receiptBytes":counts.get::<i64,_>(1),"unacknowledged":counts.get::<Option<i64>,_>(2).unwrap_or(0),"otherReceipts":counts.get::<Option<i64>,_>(3).unwrap_or(0),"tombstones":tombstones,"databaseBytes":size("mosaicmind.db"),"walBytes":size("mosaicmind.db-wal"),"blocked":blocked}),
    )
}
#[tauri::command]
pub async fn maintain_note_history(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    note_id: String,
) -> Result<Value, String> {
    let p = pool(&app, &window).await?;
    let root = app.path().app_data_dir().map_err(|_| "私有目录不可用")?;
    let fault = if app
        .config()
        .identifier
        .starts_with("com.mosaicmind.releasesmoke.markdown20261018.t11.")
    {
        std::env::var("MOSAICMIND_HISTORY_FAULT_FILE")
            .ok()
            .and_then(|f| fs::read_to_string(f).ok())
            .unwrap_or_default()
            .trim()
            .to_string()
    } else {
        String::new()
    };
    maintain(&p, &root, &note_id, &fault).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    static SEQ: AtomicUsize = AtomicUsize::new(0);
    const NOTE: &str = "22222222-2222-4222-8222-222222222222";
    const SESSION: &str = "11111111-1111-4111-8111-111111111111";
    const OP: &str = "55555555-5555-4555-8555-555555555555";
    async fn fixture(count: i64) -> (SqlitePool, std::path::PathBuf) {
        let root = std::env::temp_dir().join(format!(
            "mosaicmind-history-{}-{}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir(&root).unwrap();
        let options = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(root.join("mosaicmind.db"))
            .create_if_missing(true);
        let p = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(2)
            .connect_with(options)
            .await
            .unwrap();
        for migration in [
            include_str!("../migrations/0001_notes.sql"),
            include_str!("../migrations/0002_note_operations.sql"),
            include_str!("../migrations/0003_backup_restore.sql"),
            include_str!("../migrations/0004_core_entities.sql"),
            include_str!("../migrations/0005_library.sql"),
            include_str!("../migrations/0006_ai_pipeline.sql"),
            include_str!("../migrations/0007_multi_view_exploration.sql"),
            include_str!("../migrations/0008_view_layout_and_timeline.sql"),
            include_str!("../migrations/0009_explorer_history.sql"),
            include_str!("../migrations/0010_note_organization.sql"),
            include_str!("../migrations/0011_markdown_import.sql"),
            include_str!("../migrations/0012_document_resources.sql"),
            include_str!("../migrations/0013_draft_recovery_copies.sql"),
            include_str!("../migrations/0014_note_history.sql"),
        ] {
            sqlx::raw_sql(migration).execute(&p).await.unwrap();
        }
        sqlx::query("INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES(?,'title',?,'A','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z')").bind(NOTE).bind(body("A")).execute(&p).await.unwrap();
        for n in 2..=count {
            sqlx::query("UPDATE notes SET revision=?,content_json=?,plain_text=? WHERE id=?")
                .bind(n)
                .bind(body(&n.to_string()))
                .bind(n.to_string())
                .bind(NOTE)
                .execute(&p)
                .await
                .unwrap();
        }
        sqlx::query("UPDATE note_versions SET created_at='2026-01-01T01:00:00Z'")
            .execute(&p)
            .await
            .unwrap();
        (p, root)
    }
    fn body(s: &str) -> String {
        serde_json::to_string(&json!({"format":"markdown","schemaVersion":1,"source":s,"textFormat":{"encoding":"utf-8","bom":true,"eol":"crlf"}})).unwrap()
    }
    fn record() -> Value {
        json!({"schemaVersion":1,"sessionId":SESSION,"noteId":NOTE,"generation":1,"createdAt":"2026-01-01T00:00:00Z","projectId":null,"baseRevision":1,"localVersion":1,"committedVersion":0,"draft":{"title":"title","content":serde_json::from_str::<Value>(&body("A")).unwrap()},"pending":null,"updatedAt":1,"ignored":false,"supersedes":null})
    }
    async fn finish(p: SqlitePool, root: std::path::PathBuf) {
        p.close().await;
        fs::remove_dir_all(root).unwrap();
    }
    async fn save(p: &SqlitePool) -> Value {
        let raw = body("saved");
        let req = json!({"kind":"save","id":NOTE,"revision":1,"title":"title","content":raw,"text":"saved"});
        sqlx::query("INSERT INTO note_operations(operation_id,request_json) VALUES(?,?)")
            .bind(OP)
            .bind(req.to_string())
            .execute(p)
            .await
            .unwrap();
        json!({"id":NOTE,"draft":{"title":"title","content":serde_json::from_str::<Value>(&raw).unwrap()},"revision":1,"version":1,"operationId":OP})
    }
    #[test]
    fn framing_matches_frontend_and_preserves_exact_utf8() {
        // Independently specified ASCII vector, no ambiguous concatenation or normalization.
        assert_ne!(framed("x", &["ab", "c"]), framed("x", &["a", "bc"]));
        assert_ne!(framed("x", &["é"]), framed("x", &["e\u{301}"]));
        assert_ne!(framed("x", &["\r\n"]), framed("x", &["\n"]));
        assert!(!markdown("{\"format\":\"markdown\",\"schemaVersion\":9}"));
        assert!(markdown(&body("\u{feff}🧩  \r\n")));
    }
    #[test]
    fn bounded_grouping_retains_latest_twenty_and_current_and_is_repeatable() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(95).await;
            let a = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(a["deleted"], 50);
            assert_eq!(a["range"]["count"], 45);
            let b = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(b["deleted"], 25);
            assert_eq!(b["range"]["count"], 20);
            let c = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(c["deleted"], 0);
            assert_eq!(c["range"]["newest"], 95);
            finish(p, root).await;
        });
    }
    #[test]
    fn protected_over_budget_is_reported_without_deleting_protected_rows() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(210).await;
            sqlx::query("UPDATE note_versions SET protected_until='2999-01-01T00:00:00Z'")
                .execute(&p)
                .await
                .unwrap();
            let r = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(r["deleted"], 0);
            assert_eq!(r["overBudget"], true);
            assert_eq!(r["range"]["count"], 210);
            finish(p, root).await;
        });
    }
    #[test]
    fn transaction_failure_rolls_back_backfill_delete_epoch_and_receipt_changes() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(45).await;
            let (before,): (i64,) =
                sqlx::query_as("SELECT epoch FROM note_history_state WHERE note_id=?")
                    .bind(NOTE)
                    .fetch_one(&p)
                    .await
                    .unwrap();
            assert!(maintain(&p, &root, NOTE, "before-commit").await.is_err());
            let(count,pending,epoch):(i64,i64,i64)=sqlx::query_as("SELECT count(*),sum(hash_state='pending-v1'),(SELECT epoch FROM note_history_state WHERE note_id=?) FROM note_versions").bind(NOTE).fetch_one(&p).await.unwrap();
            assert_eq!((count, pending, epoch), (45, 45, before));
            finish(p, root).await;
        });
    }
    #[test]
    fn unsupported_content_and_forged_hashes_remain_conservatively_retained() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(45).await;
            let raw = "{\"format\":\"future\",\"schemaVersion\":99}";
            sqlx::query("UPDATE note_versions SET content_json=?,content_hash=?,snapshot_hash=?,hash_state='verified-v1' WHERE revision=1")
                .bind(raw).bind(framed("mosaicmind.content-json.v1", &[raw])).bind(framed("mosaicmind.snapshot.v1", &["title",raw])).execute(&p).await.unwrap();
            sqlx::query("UPDATE note_versions SET content_hash='forged',snapshot_hash='forged',hash_state='verified-v1' WHERE revision=2").execute(&p).await.unwrap();
            let r = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(r["deleted"], 23);
            assert_eq!(r["dependentOrInvalidSkipped"], 2);
            assert_eq!(r["range"]["count"], 22);
            let (preserved,): (i64,) =
                sqlx::query_as("SELECT count(*) FROM note_versions WHERE revision IN (1,2)")
                    .fetch_one(&p)
                    .await
                    .unwrap();
            assert_eq!(preserved, 2);
            finish(p, root).await;
        });
    }
    #[test]
    fn corrupted_unknown_or_quarantined_logs_block_all_pruning() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(40).await;
            fs::create_dir(root.join("drafts-v1")).unwrap();
            fs::write(root.join("drafts-v1/unknown.draft"), "{broken").unwrap();
            let r = maintain(&p, &root, NOTE, "").await.unwrap();
            assert!(r["blocked"].is_string());
            assert_eq!(r["deleted"], 0);
            assert!(root.join("drafts-v1/unknown.draft").exists());
            fs::remove_file(root.join("drafts-v1/unknown.draft")).unwrap();
            fs::create_dir(root.join("drafts-v1/quarantine")).unwrap();
            fs::write(root.join("drafts-v1/quarantine/evidence"), "preserve").unwrap();
            let r = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(r["deleted"], 0);
            assert!(r["blocked"].as_str().unwrap().contains("隔离"));
            finish(p, root).await;
        });
    }
    #[test]
    fn durable_ack_is_required_and_expired_ids_can_never_execute_or_change_payload() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(1).await;
            let intent = save(&p).await;
            let mut r = record();
            r["baseRevision"] = json!(2);
            r["committedVersion"] = json!(1);
            r["draft"] = intent["draft"].clone();
            assert!(acknowledge(&p, &root, r.clone(), intent.clone())
                .await
                .is_err());
            crate::draft_recovery::write(&root.join("drafts-v1"), &r, "").unwrap();
            acknowledge(&p, &root, r.clone(), intent.clone())
                .await
                .unwrap();
            sqlx::query(
                "UPDATE note_operation_acknowledgements SET acknowledged_at='2026-01-01T00:00:00Z'",
            )
            .execute(&p)
            .await
            .unwrap();
            let result = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(result["compacted"], 1);
            // Unknown/incomplete receipts retain both identity and their real request byte cost.
            let unknown = json!({"kind":"future","id":NOTE,"payload":"保守保留"}).to_string();
            sqlx::query("INSERT INTO note_operations(operation_id,request_json) VALUES('66666666-6666-4666-8666-666666666666',?)").bind(&unknown).execute(&p).await.unwrap();
            let incomplete = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(incomplete["compacted"], 0);
            assert_eq!(incomplete["receipts"], 1);
            assert_eq!(incomplete["receiptBytes"], unknown.len());
            assert_eq!(incomplete["otherReceipts"], 1);
            let (hash,): (String,) = sqlx::query_as(
                "SELECT request_hash FROM note_operation_tombstones WHERE operation_id=?",
            )
            .bind(OP)
            .fetch_one(&p)
            .await
            .unwrap();
            assert_eq!(hash.len(), 64);
            for request in [
                json!({"kind":"save","id":NOTE,"revision":2,"title":"changed","content":body("malicious"),"text":"malicious"}),
                json!({"kind":"create","id":NOTE}),
            ] {
                assert!(sqlx::query("INSERT INTO note_operations(operation_id,request_json) VALUES(?,?) ON CONFLICT(operation_id) DO NOTHING").bind(OP).bind(request.to_string()).execute(&p).await.unwrap_err().to_string().contains("note_operation_expired"));
            }
            let (revision,): (i64,) = sqlx::query_as("SELECT revision FROM notes WHERE id=?")
                .bind(NOTE)
                .fetch_one(&p)
                .await
                .unwrap();
            assert_eq!(revision, 2);
            finish(p, root).await;
        });
    }
    #[test]
    fn pending_intents_protect_even_acknowledged_receipts_and_history_dependencies() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(1).await;
            let intent = save(&p).await;
            sqlx::query(
                "INSERT INTO note_operation_acknowledgements VALUES(?,'2026-01-01T00:00:00Z')",
            )
            .bind(OP)
            .execute(&p)
            .await
            .unwrap();
            let mut r = record();
            r["pending"] = intent;
            crate::draft_recovery::write(&root.join("drafts-v1"), &r, "").unwrap();
            let result = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(result["compacted"], 0);
            let mut next = r.clone();
            next["generation"] = json!(2);
            next["pending"] = Value::Null;
            next["baseRevision"] = json!(2);
            next["committedVersion"] = json!(1);
            crate::draft_recovery::write(&root.join("drafts-v1"), &next, "").unwrap();
            assert_eq!(maintain(&p, &root, NOTE, "").await.unwrap()["compacted"], 0); // predecessor still contains pending
            finish(p, root).await;
        });
    }
    #[test]
    fn lost_maintenance_response_is_observable_from_durable_facts_and_retry_is_safe() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(45).await;
            assert!(maintain(&p, &root, NOTE, "after-commit").await.is_err());
            let r = maintain(&p, &root, NOTE, "").await.unwrap();
            assert_eq!(r["range"]["count"], 20);
            assert_eq!(r["range"]["removed"], 25);
            assert_eq!(r["deleted"], 0);
            assert!(r["databaseBytes"].as_u64().unwrap() > 0);
            finish(p, root).await;
        });
    }
    #[test]
    fn maintenance_and_new_intent_publication_share_the_same_os_lock() {
        tauri::async_runtime::block_on(async {
            let (p, root) = fixture(1).await;
            let (lock, _) = guard(root.join("drafts-v1")).await.unwrap();
            let path = root.join("drafts-v1");
            let (tx, rx) = std::sync::mpsc::channel();
            let task = std::thread::spawn(move || {
                crate::draft_recovery::write(&path, &record(), "").unwrap();
                tx.send(()).unwrap();
            });
            assert!(rx
                .recv_timeout(std::time::Duration::from_millis(60))
                .is_err());
            drop(lock);
            rx.recv_timeout(std::time::Duration::from_secs(2)).unwrap();
            task.join().unwrap();
            finish(p, root).await;
        });
    }
}
