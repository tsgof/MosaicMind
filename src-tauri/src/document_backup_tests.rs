use super::*;
#[path = "whiteboard_tests.rs"]
mod whiteboards;
#[path = "navigation_tests.rs"]
mod navigation;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions};
const NOTE: &str = "10000000-0000-4000-8000-000000000001";
const OP: &str = "20000000-0000-4000-8000-000000000001";
fn dir() -> PathBuf {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = N.fetch_add(1, Ordering::SeqCst);
    let dir = std::env::temp_dir().join(format!(
        "mosaicmind-t12-{}-{}-{n}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    fs::create_dir(&dir).unwrap();
    dir
}
async fn database(root: &Path) -> SqlitePool {
    let opts = SqliteConnectOptions::new()
        .filename(root.join("mosaicmind.db"))
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .busy_timeout(std::time::Duration::from_secs(5));
    let p = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await
        .unwrap();
    for sql in [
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
        include_str!("../migrations/0015_document_backups.sql"),
        include_str!("../migrations/0016_document_workflow.sql"),
        include_str!("../migrations/0017_standalone_mindmaps.sql"),
        include_str!("../migrations/0018_application_operations.sql"),
        include_str!("../migrations/0019_application_object_references.sql"),
        include_str!("../migrations/0020_application_operation_lifecycle.sql"),
        include_str!("../migrations/0021_whiteboards.sql"),
        include_str!("../migrations/0022_navigation_bookmarks.sql"),
    ] {
        sqlx::raw_sql(sql).execute(&p).await.unwrap();
    }
    p
}
async fn base(p: &SqlitePool) -> Value {
    let raw = r#"{"format":"markdown","schemaVersion":1,"source":"\uFEFF首行  \r\ne\u0301 🧩\r\n","textFormat":{"encoding":"utf-8","bom":true,"eol":"crlf"}}"#;
    sqlx::query("INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES(?, '标题', ?, ?, '2026-10-18T00:00:00.000Z','2026-10-18T00:00:00.000Z')").bind(NOTE).bind(raw).bind("\u{feff}首行  \r\ne\u{301} 🧩\r\n").execute(p).await.unwrap();
    let mut v = snapshot(p).await.unwrap();
    check_all(&mut v);
    v
}
fn check_all(v: &mut Value) {
    let keys = fmt::records(v)
        .iter()
        .map(|(t, r)| format!("{t}:{}", r["id"].as_str().unwrap()))
        .collect::<Vec<_>>();
    for k in keys {
        v["targets"][k] = json!([]);
    }
}
async fn intent(p: &SqlitePool, root: &Path, v: &Value) -> Value {
    let (m, a) = plan(p, root, OP, v).await.unwrap();
    json!({"id":OP,"target":"isolated","packageHash":digest(b"source"),"archiveHash":digest(b"archive"),"snapshotHash":digest(&serde_json::to_vec(v).unwrap()),"mapping":m,"assets":a})
}
fn add_asset(v: &mut Value, bytes: &[u8], number: u32) -> (String, String) {
    let id = format!("30000000-0000-4000-8000-{number:012}");
    let storage = format!("40000000-0000-4000-8000-{number:012}");
    v["tables"]["asset_records"].as_array_mut().unwrap().push(json!({"id":id,"original_file_name":"file.txt","source":format!("mosaicmind-asset://{storage}"),"imported_at":"2026-10-18T00:00:00.000Z","sha256":digest(bytes),"mime_type":"text/plain","kind":"text","project_id":null,"folder_id":null,"favorite":0,"note_id":null,"size_bytes":bytes.len(),"deleted_at":null}));
    v["tables"]["asset_attachments"].as_array_mut().unwrap().push(json!({"id":format!("attachment-{number}"),"asset_id":id,"note_id":NOTE,"created_at":"2026-10-18T00:00:00.000Z"}));
    (id, storage)
}

fn map_document() -> Value {
    use base64::Engine;
    let mut image = std::io::Cursor::new(Vec::new());
    image::DynamicImage::new_rgb8(3, 4)
        .write_to(&mut image, image::ImageFormat::Png)
        .unwrap();
    let topics:Vec<Value>=(0..4).map(|i|json!({"id":format!("topic-{i}"),"mapId":"synthetic-map","parentId":if i==0{Value::Null}else{json!("topic-0")},"role":if i==0{"main"}else{"topic"},"order":if i==0{0}else{i-1},"text":"中文组合 e\u{301} 🧩".repeat(60),"note":"长备注\r\n".repeat(200),"side":"auto","collapsed":i==1,"locked":false,"x":0,"y":0,"style":{"fontSize":16,"width":180,"color":null,"fill":null,"border":null,"bold":false,"shape":"diamond"},"styleOverrides":{"fill":"#123456"},"branchStyle":{}})).collect();
    let relations:Vec<Value>=(1..4).map(|i|json!({"id":format!("relation-{i}"),"mapId":"synthetic-map","sourceId":format!("topic-{i}"),"targetId":format!("topic-{}",if i==3{1}else{i+1}),"label":"多关系备注","direction":"both","line":"dashed","color":"#123456","routing":{"kind":"curve","bend":60}})).collect();
    json!({"schemaVersion":1,"id":"synthetic-map","projectId":null,"title":"中文背景导图","rootId":"topic-0","layout":"bilateral","gap":32,"palette":"branches","background":"dots","theme":"midnight","topics":topics,"relationships":relations,"backgroundImage":{"data":format!("data:image/png;base64,{}",base64::engine::general_purpose::STANDARD.encode(image.into_inner())),"fit":"tile","opacity":35}})
}
async fn seed_map(p: &SqlitePool) -> Value {
    let mut d = map_document();
    for rev in 0..3 {
        d["title"] = json!(format!("中文背景导图 {rev}"));
        let req=json!({"operationId":format!("map-seed-{rev}"),"mapId":"synthetic-map","sessionId":"synthetic-session","localVersion":rev,"expectedRevision":rev,"kind":if rev==0{"create"}else{"save"},"snapshot":d}).to_string();
        crate::mindmap::commit(p, &req, &digest(req.as_bytes()))
            .await
            .unwrap();
    }
    d
}

async fn database_reopen(root: &Path) -> SqlitePool {
    SqlitePoolOptions::new()
        .max_connections(2)
        .connect_with(
            SqliteConnectOptions::new()
                .filename(root.join("mosaicmind.db"))
                .foreign_keys(true),
        )
        .await
        .unwrap()
}

#[path = "document_backup_formats_tests.rs"]
mod formats;

#[path = "document_backup_archives_tests.rs"]
mod archives;

#[path = "document_backup_restore_tests.rs"]
mod restore;
