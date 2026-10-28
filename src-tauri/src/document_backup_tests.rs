use super::*;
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
#[test]
fn rejects_duplicate_json_keys_escaped_duplicates_and_deep_nesting() {
    for b in [
        r#"{"id":1,"id":2}"#.as_bytes(),
        r#"{"id":1,"\u0069d":2}"#.as_bytes(),
    ] {
        assert!(fmt::json_limited(b).is_err());
    }
    let deep = format!("{}0{}", "[".repeat(150), "]".repeat(150));
    assert!(fmt::json_limited(deep.as_bytes()).is_err());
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
#[test]
fn v3_mixed_roundtrip_history_background_mapping_idempotency_and_reopen() {
    tauri::async_runtime::block_on(async {
        let root = dir();
        let p = database(&root).await;
        base(&p).await;
        let original = seed_map(&p).await;
        let mut v = snapshot(&p).await.unwrap();
        check_all(&mut v);
        assert_eq!(v["version"], 3);
        assert_eq!(maps::backgrounds(&v), 4);
        fmt::validate(&v).unwrap();
        let package = root.join("v3.package");
        archive(&package, &v, None, &root, &AtomicBool::new(false)).unwrap();
        assert_eq!(&fs::read(&package).unwrap()[..8], fmt::MAGIC_V3);
        let (decoded, _) = selected(&mut open(&package).unwrap()).unwrap();
        assert_eq!(decoded, v);
        let intent = intent(&p, &root, &v).await;
        let result = commit(&p, &root, &intent, &v, None).await.unwrap();
        assert_eq!(result["mindmaps"], 1);
        assert_eq!(result["mindmapHistory"], 3);
        assert_eq!(result, commit(&p, &root, &intent, &v, None).await.unwrap());
        let restored = s(&result["mapping"]["mindmap_documents"], "synthetic-map").unwrap();
        let raw: String =
            sqlx::query_scalar("SELECT snapshot_json FROM mindmap_documents WHERE id=?")
                .bind(restored)
                .fetch_one(&p)
                .await
                .unwrap();
        let d: Value = serde_json::from_str(&raw).unwrap();
        crate::mindmap_io::validate_exchange(
            &json!({"format":"mosaicmind-mindmap","formatVersion":1,"document":d}),
        )
        .unwrap();
        assert_eq!(d["backgroundImage"], original["backgroundImage"]);
        assert_eq!(d["topics"][1]["collapsed"], true);
        assert_eq!(d["topics"][1]["text"], original["topics"][1]["text"]);
        let topics: i64 = sqlx::query_scalar("SELECT count(*) FROM mindmap_topics WHERE map_id=?")
            .bind(restored)
            .fetch_one(&p)
            .await
            .unwrap();
        assert_eq!(topics, 4);
        let rels: i64 =
            sqlx::query_scalar("SELECT count(*) FROM mindmap_relationships WHERE map_id=?")
                .bind(restored)
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(rels, 3);
        let versions: Vec<String> =
            sqlx::query_scalar("SELECT snapshot_json FROM mindmap_versions WHERE map_id=?")
                .bind(restored)
                .fetch_all(&p)
                .await
                .unwrap();
        for raw in versions {
            let h: Value = serde_json::from_str(&raw).unwrap();
            assert_eq!(h["topics"][0]["id"], d["topics"][0]["id"]);
            crate::mindmap::validate(&h).unwrap();
        }
        let source: String = sqlx::query_scalar(
            "SELECT snapshot_json FROM mindmap_documents WHERE id='synthetic-map'",
        )
        .fetch_one(&p)
        .await
        .unwrap();
        assert_eq!(serde_json::from_str::<Value>(&source).unwrap(), original);
        p.close().await;
        let p = database_reopen(&root).await;
        assert!(checked_receipt(&p, &intent).await.unwrap().is_some());
        let mut next = snapshot(&p).await.unwrap();
        check_all(&mut next);
        fmt::validate(&next).unwrap();
        assert_eq!(rows(&next, "mindmap_documents").unwrap().len(), 2);
        p.close().await;
        fs::remove_dir_all(root).unwrap();
    });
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
#[test]
fn v3_rejects_corrupt_schema_relations_background_budget_and_rolls_back_batch() {
    tauri::async_runtime::block_on(async {
        let root = dir();
        let p = database(&root).await;
        base(&p).await;
        seed_map(&p).await;
        let mut v = snapshot(&p).await.unwrap();
        check_all(&mut v);
        for mutation in 0..6 {
            let mut bad = v.clone();
            let mut d = map_document();
            match mutation {
                0 => d["relationships"][0]["targetId"] = json!("missing"),
                1 => d["backgroundImage"]["data"] = json!("data:image/png;base64,aGVsbG8="),
                2 => d["topics"][0]["unknown"] = json!(true),
                3 => d["topics"][0]["text"] = json!("中".repeat(4097)),
                4 => d["relationships"] = json!(vec![d["relationships"][0].clone(); 10001]),
                _ => d["title"] = json!("x".repeat(crate::mindmap::LIMIT)),
            }
            bad["tables"]["mindmap_documents"][0]["snapshot_json"] = json!(d.to_string());
            assert!(fmt::validate(&bad).is_err());
        }
        let mut bad = v.clone();
        bad["tables"]["mindmap_versions"] = json!([]);
        assert!(fmt::validate(&bad).is_err());
        let intent = intent(&p, &root, &v).await;
        sqlx::raw_sql("CREATE TRIGGER fail_map_restore BEFORE INSERT ON mindmap_relationships BEGIN SELECT RAISE(ABORT,'synthetic rollback'); END").execute(&p).await.unwrap();
        assert!(commit(&p, &root, &intent, &v, None).await.is_err());
        for (table, n) in [
            ("notes", 1),
            ("mindmap_documents", 1),
            ("mindmap_versions", 3),
            ("document_backup_restores", 0),
        ] {
            let count: i64 = sqlx::query_scalar(&format!("SELECT count(*) FROM {table}"))
                .fetch_one(&p)
                .await
                .unwrap();
            assert_eq!(count, n);
        }
        sqlx::raw_sql("DROP TRIGGER fail_map_restore")
            .execute(&p)
            .await
            .unwrap();
        let r = commit(&p, &root, &intent, &v, None).await.unwrap();
        assert_eq!(r, checked_receipt(&p, &intent).await.unwrap().unwrap());
        p.close().await;
        // Match the existing Windows pool-shutdown cleanup guard below. Business
        // assertions have completed; only transient sharing/lock errors may retry.
        for attempt in 0..40 {
            match fs::remove_dir_all(&root) {
                Ok(()) => break,
                Err(error) if cfg!(windows) && matches!(error.raw_os_error(), Some(32) | Some(33)) && attempt < 39 => {
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                Err(error) => panic!("test database cleanup failed: {error}"),
            }
        }
    });
}
#[test]
fn real_v2_container_stays_v2_and_never_acquires_maps() {
    let root = dir();
    let v = fmt::new_snapshot("2026-10-27T00:00:00.000Z");
    let file = root.join("v2.package");
    archive(&file, &v, None, &root, &AtomicBool::new(false)).unwrap();
    let (read, _) = selected(&mut open(&file).unwrap()).unwrap();
    assert_eq!(read, v);
    assert!(read["tables"].get("mindmap_documents").is_none());
    assert_eq!(&fs::read(file).unwrap()[..8], fmt::MAGIC);
    fs::remove_dir_all(root).unwrap();
}
#[test]
fn snapshot_preserves_exact_raw_json_source_format_and_wal() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let v = base(&p).await;
        assert!(d.join("mosaicmind.db-wal").exists());
        assert_eq!(rows(&v, "notes").unwrap().len(), 1);
        let raw = s(&rows(&v, "notes").unwrap()[0], "content_json").unwrap();
        let c = content(raw).unwrap();
        assert_eq!(c["source"], "\u{feff}首行  \r\ne\u{301} 🧩\r\n");
        assert_eq!(c["textFormat"]["bom"], true);
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn archive_over_32_mib_roundtrip_uses_bounded_resource_streams() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let mut v = base(&p).await;
        let asset_root = d.join("assets");
        fs::create_dir(&asset_root).unwrap();
        for n in 0..5 {
            let bytes = vec![b'a' + n as u8; 8 * 1024 * 1024];
            let (_, storage) = add_asset(&mut v, &bytes, n);
            fs::write(asset_root.join(format!("{storage}.bin")), bytes).unwrap();
        }
        fmt::validate(&v).unwrap();
        let target = d.join("package");
        let h = archive(&target, &v, None, &asset_root, &AtomicBool::new(false)).unwrap();
        assert!(fs::metadata(&target).unwrap().len() > 32 * 1024 * 1024);
        let (decoded, actual) = fmt::verify_archive(&mut open(&target).unwrap()).unwrap();
        assert_eq!(v, decoded);
        assert_eq!(h, actual);
        // Restore into a different empty SQLite pool and physically distinct resource directory.
        let target_root = d.join("target");
        fs::create_dir(&target_root).unwrap();
        let dest = database(&target_root).await;
        let req = intent(&dest, &target_root, &v).await;
        let cache = target_root.join("cache");
        fs::create_dir(&cache).unwrap();
        fs::copy(&target, cache.join(format!("{OP}.package"))).unwrap();
        // Exercise the production file publication logic without the isolated-only fault hook.
        restore_files(
            &cache,
            &target_root,
            OP,
            &req,
            &v,
            &AtomicBool::new(false),
            None,
        )
        .unwrap();
        let r = commit(&dest, &target_root, &req, &v, None).await.unwrap();
        assert_eq!(r["resources"], 5);
        for a in rows(&v, "asset_records").unwrap() {
            let storage = s(&req["assets"][s(a, "id").unwrap()], "storage").unwrap();
            verify_resource(
                &target_root.join("assets").join(format!("{storage}.bin")),
                8 * 1024 * 1024,
                s(a, "sha256").unwrap(),
            )
            .unwrap();
        }
        dest.close().await;
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn rejects_versions_hashes_missing_trailing_bytes_and_invalid_foreign_keys() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let v = base(&p).await;
        for (key, value) in [
            ("version", json!(99)),
            ("hashVersion", json!(2)),
            ("extra", json!(true)),
        ] {
            let mut bad = v.clone();
            bad[key] = value;
            assert!(fmt::validate(&bad).is_err());
        }
        let mut bad = v.clone();
        bad["tables"]["notes"]
            .as_array_mut()
            .unwrap()
            .push(rows(&v, "notes").unwrap()[0].clone());
        assert!(fmt::validate(&bad).is_err());
        let mut bad = v.clone();
        bad["tables"]["notes"][0]["project_id"] = json!("absent");
        assert!(fmt::validate(&bad).is_err());
        let mut bad = v.clone();
        bad["tables"]["note_versions"][0]["hash_state"] = json!("verified-v1");
        assert!(fmt::validate(&bad).is_err());
        let target = d.join("package");
        archive(&target, &v, None, &d, &AtomicBool::new(false)).unwrap();
        let bytes = fs::read(&target).unwrap();
        for kind in 0..3 {
            let mut b = bytes.clone();
            if kind == 0 {
                b[16] ^= 1;
            } else if kind == 1 {
                b.truncate(b.len() - 1);
            } else {
                b.push(0);
            }
            fs::write(&target, b).unwrap();
            assert!(fmt::verify_archive(&mut open(&target).unwrap()).is_err());
        }
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn malicious_archive_ids_paths_and_extra_fields_are_never_extracted() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let mut v = base(&p).await;
        add_asset(&mut v, b"bytes", 1);
        for path in [
            "../escape",
            "C:\\evil",
            "\\\\server\\share",
            "/absolute",
            "x/../escape",
            "FILE.bin",
            "x:y",
        ] {
            let mut bad = v.clone();
            bad["tables"]["asset_records"][0]["source"] =
                json!(format!("mosaicmind-asset://{path}"));
            assert!(fmt::validate(&bad).is_err());
        }
        let mut bad = v.clone();
        bad["tables"]["asset_records"][0]["path"] = json!("../escape");
        assert!(fmt::validate(&bad).is_err());
        let mut bad = v.clone();
        bad["tables"]["asset_records"][0]["size_bytes"] = json!(fmt::FILE_LIMIT + 1);
        assert!(fmt::validate(&bad).is_err());
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn independent_restore_preserves_revision_gaps_hashes_and_followup_save() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let mut v = base(&p).await;
        let mut old = rows(&v, "note_versions").unwrap()[0].clone();
        old["id"] = json!("old-history");
        old["revision"] = json!(1);
        v["tables"]["notes"][0]["revision"] = json!(5);
        v["tables"]["note_versions"][0]["revision"] = json!(5);
        v["tables"]["note_versions"]
            .as_array_mut()
            .unwrap()
            .push(old);
        v["tables"]["note_history_state"][0]["removed"] = json!(3);
        v["targets"]["note_versions:old-history"] = json!([]);
        fmt::validate(&v).unwrap();
        let req = intent(&p, &d, &v).await;
        let result = commit(&p, &d, &req, &v, None).await.unwrap();
        let new = mapped(&req["mapping"], "notes", NOTE).unwrap();
        assert_eq!(result["notes"], 1);
        let revs: Vec<i64> = sqlx::query_scalar(
            "SELECT revision FROM note_versions WHERE note_id=? ORDER BY revision",
        )
        .bind(new)
        .fetch_all(&p)
        .await
        .unwrap();
        assert_eq!(revs, vec![1, 5]);
        let removed: i64 =
            sqlx::query_scalar("SELECT removed FROM note_history_state WHERE note_id=?")
                .bind(new)
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(removed, 3);
        let h:(String,String,String)=sqlx::query_as("SELECT content_json,title,snapshot_hash FROM note_versions WHERE note_id=? AND revision=5").bind(new).fetch_one(&p).await.unwrap();
        assert_eq!(
            h.2,
            crate::note_history::framed("mosaicmind.snapshot.v1", &[&h.1, &h.0])
        );
        sqlx::query("UPDATE notes SET revision=revision+1 WHERE id=?")
            .bind(new)
            .execute(&p)
            .await
            .unwrap();
        let max: i64 =
            sqlx::query_scalar("SELECT max(revision) FROM note_versions WHERE note_id=?")
                .bind(new)
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(max, 6);
        assert_eq!(commit(&p, &d, &req, &v, None).await.unwrap(), result);
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM notes")
            .fetch_one(&p)
            .await
            .unwrap();
        assert_eq!(total, 2);
        // Portable provenance must not turn T11's eligible-history pruning into an FK failure.
        sqlx::query("DELETE FROM note_versions WHERE note_id=? AND revision=1")
            .bind(new)
            .execute(&p)
            .await
            .unwrap();
        let provenance: i64 = sqlx::query_scalar("SELECT count(*) FROM document_backup_provenance")
            .fetch_one(&p)
            .await
            .unwrap();
        assert_eq!(provenance, 1);
        assert!(receipt(&p, OP, &digest(&serde_json::to_vec(&req).unwrap()))
            .await
            .unwrap()
            .is_some());
        let mut changed = req.clone();
        changed["packageHash"] = json!("b".repeat(64));
        assert!(commit(&p, &d, &changed, &v, None)
            .await
            .unwrap_err()
            .contains("不同"));
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn transaction_failure_leaves_no_partial_documents_organizations_or_receipt() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let v = base(&p).await;
        let req = intent(&p, &d, &v).await;
        sqlx::raw_sql("CREATE TRIGGER fail_t12 BEFORE INSERT ON document_backup_provenance BEGIN SELECT RAISE(ABORT,'test rollback'); END;").execute(&p).await.unwrap();
        assert!(commit(&p, &d, &req, &v, None).await.is_err());
        let total: i64 = sqlx::query_scalar("SELECT count(*) FROM notes")
            .fetch_one(&p)
            .await
            .unwrap();
        assert_eq!(total, 1);
        assert!(receipt(&p, OP, &digest(&serde_json::to_vec(&req).unwrap()))
            .await
            .unwrap()
            .is_none());
        sqlx::raw_sql("DROP TRIGGER fail_t12")
            .execute(&p)
            .await
            .unwrap();
        commit(&p, &d, &req, &v, None).await.unwrap();
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn legacy_v1_reads_real_envelope_and_preserves_trash_but_not_invented_history() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let payload = json!({"format":"mosaicmind-notes","version":1,"createdAt":"2026-10-18T00:00:00.000Z","notes":[{"id":NOTE,"title":"旧笔记","document":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"原文  🧩 e\u{301}"}]}]},"plainText":"原文  🧩 e\u{301}","createdAt":"2026-10-18T00:00:00.000Z","updatedAt":"2026-10-18T01:00:00.000Z","deletedAt":"2026-10-18T02:00:00.000Z","revision":8}]});
        let raw = serde_json::to_string(&payload).unwrap();
        let path = d.join("old.json");
        fs::write(
            &path,
            serde_json::to_vec(&json!({"payload":raw,"sha256":digest(raw.as_bytes())})).unwrap(),
        )
        .unwrap();
        let (v, _) = selected(&mut open(&path).unwrap()).unwrap();
        assert_eq!(v["legacy"], true);
        assert_eq!(rows(&v, "note_versions").unwrap().len(), 1);
        assert_eq!(rows(&v, "notes").unwrap()[0]["revision"], 8);
        assert!(!rows(&v, "notes").unwrap()[0]["deleted_at"].is_null());
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn cancel_does_not_publish_and_existing_output_is_never_overwritten() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let v = base(&p).await;
        let stage = d.join("cancelled");
        assert!(archive(&stage, &v, None, &d, &AtomicBool::new(true)).is_ok());
        let target = d.join("existing");
        fs::write(&target, b"user file").unwrap();
        assert!(write_package(&d, &v, None, &d, &AtomicBool::new(false), &target).is_err());
        assert_eq!(fs::read(&target).unwrap(), b"user file");
        let absent = d.join("absent");
        assert!(write_package(&d, &v, None, &d, &AtomicBool::new(true), &absent).is_err());
        assert!(!absent.exists());
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}
#[test]
fn source_snapshot_survives_subsequent_save_and_history_maintenance() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let v = base(&p).await;
        sqlx::query("UPDATE notes SET title='later',revision=revision+1 WHERE id=?")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        sqlx::query("DELETE FROM note_versions WHERE note_id=? AND revision=1")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        let target = d.join("snapshot");
        archive(&target, &v, None, &d, &AtomicBool::new(false)).unwrap();
        let (saved, _) = fmt::verify_archive(&mut open(&target).unwrap()).unwrap();
        assert_eq!(saved, v);
        assert_eq!(rows(&saved, "notes").unwrap()[0]["title"], "标题");
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}

#[test]
fn exact_resource_token_patches_preserve_code_plain_text_feff_crlf_and_hashes() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let mut v = base(&p).await;
        let bytes = b"attachment\r\n";
        let (asset, storage) = add_asset(&mut v, bytes, 1);
        let logical = "50000000-0000-4000-8000-000000000001";
        v["tables"]["bindings"] = json!([{"id":logical,"note_id":NOTE,"asset_id":asset,"name":"file.txt","sha256":digest(bytes),"size":bytes.len(),"mime":"text/plain","kind":"text"}]);
        let source=format!("\u{feff}🧩 [附件](mosaicmind-resource:{logical})  \r\n```\r\nmosaicmind-resource:{logical}\r\n```\r\n普通文本 mosaicmind-resource:{logical}\r\n");
        let start = source.find("mosaicmind-resource:").unwrap();
        let a = source[..start].encode_utf16().count();
        let token = format!("mosaicmind-resource:{logical}");
        let target = json!([{"start":a,"end":a+token.len(),"raw":token,"url":token,"kind":"link"}]);
        let mut c = content(s(&rows(&v, "notes").unwrap()[0], "content_json").unwrap()).unwrap();
        c["source"] = json!(source);
        let raw = serde_json::to_string(&c).unwrap();
        for table in ["notes", "note_versions"] {
            v["tables"][table][0]["content_json"] = json!(raw);
            v["tables"][table][0]["plain_text"] = json!(source);
            let id = s(&v["tables"][table][0], "id").unwrap().to_owned();
            v["targets"][format!("{table}:{id}")] = target.clone();
        }
        fmt::validate(&v).unwrap();
        fmt::validate_targets(&v, true).unwrap();
        let target_root = d.join("target");
        fs::create_dir(&target_root).unwrap();
        let dest = database(&target_root).await;
        let req = intent(&dest, &target_root, &v).await;
        let cache = target_root.join("cache");
        fs::create_dir(&cache).unwrap();
        let resource_root = d.join("assets");
        fs::create_dir(&resource_root).unwrap();
        fs::write(resource_root.join(format!("{storage}.bin")), bytes).unwrap();
        archive(
            &cache.join(format!("{OP}.package")),
            &v,
            None,
            &resource_root,
            &AtomicBool::new(false),
        )
        .unwrap();
        restore_files(
            &cache,
            &target_root,
            OP,
            &req,
            &v,
            &AtomicBool::new(false),
            None,
        )
        .unwrap();
        commit(&dest, &target_root, &req, &v, None).await.unwrap();
        let new = mapped(&req["mapping"], "notes", NOTE).unwrap();
        let changed: String = sqlx::query_scalar("SELECT content_json FROM notes WHERE id=?")
            .bind(new)
            .fetch_one(&dest)
            .await
            .unwrap();
        let changed = content(&changed).unwrap();
        let new_logical =
            mapped(&req["mapping"], "bindings", &format!("{NOTE}:{logical}")).unwrap();
        let expected = source.replacen(&token, &format!("mosaicmind-resource:{new_logical}"), 1);
        assert_eq!(changed["source"], expected);
        assert_eq!(changed["textFormat"], c["textFormat"]);
        assert!(crate::resource_files::resolve_in(&dest, new, new_logical)
            .await
            .is_ok());
        assert!(crate::resource_files::resolve_in(&dest, NOTE, new_logical)
            .await
            .is_err());
        assert!(crate::resource_files::resolve_in(&dest, new, logical)
            .await
            .is_err());
        let ops: i64 = sqlx::query_scalar("SELECT count(*) FROM note_operations")
            .fetch_one(&dest)
            .await
            .unwrap();
        assert_eq!(ops, 0);
        let again = snapshot(&dest).await.unwrap();
        assert_eq!(rows(&again, "bindings").unwrap().len(), 1);
        sqlx::query("DELETE FROM asset_attachments WHERE note_id=?")
            .bind(new)
            .execute(&dest)
            .await
            .unwrap();
        assert!(checked_receipt(&dest, &req)
            .await
            .unwrap_err()
            .contains("未知"));
        dest.close().await;
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}

#[test]
fn organization_containers_hierarchy_tags_links_trash_and_immutable_source() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        base(&p).await;
        sqlx::raw_sql("INSERT INTO workspaces(id,name,root_path) VALUES('60000000-0000-4000-8000-000000000001','工作区','C:/private/never-export');INSERT INTO projects(id,workspace_id,name,description) VALUES('60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000001','项目','excluded');INSERT INTO folders(id,project_id,name) VALUES('60000000-0000-4000-8000-000000000003','60000000-0000-4000-8000-000000000002','根');INSERT INTO folders(id,project_id,parent_id,name) VALUES('60000000-0000-4000-8000-000000000004','60000000-0000-4000-8000-000000000002','60000000-0000-4000-8000-000000000003','子');UPDATE notes SET project_id='60000000-0000-4000-8000-000000000002',deleted_at='2026-10-18T01:00:00.000Z';INSERT INTO note_organization VALUES('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000004',1);INSERT INTO tags(id,name) VALUES('60000000-0000-4000-8000-000000000005','实际标签');INSERT INTO tags(id,name) VALUES('60000000-0000-4000-8000-000000000006','未使用标签');INSERT INTO note_tags VALUES('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000005');INSERT INTO note_tag_links(note_id,tag_id) VALUES('10000000-0000-4000-8000-000000000001','60000000-0000-4000-8000-000000000005');INSERT INTO note_links(id,source_note_id,target_note_id,label) VALUES('link1','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','自链接');").execute(&p).await.unwrap();
        let mut v = snapshot(&p).await.unwrap();
        check_all(&mut v);
        assert_eq!(rows(&v, "tags").unwrap().len(), 1);
        assert!(v["tables"]["workspaces"][0].get("root_path").is_none());
        assert!(v["tables"]["projects"][0].get("description").is_none());
        let req = intent(&p, &d, &v).await;
        commit(&p, &d, &req, &v, None).await.unwrap();
        let new = mapped(&req["mapping"], "notes", NOTE).unwrap();
        let row: (String, i64) =
            sqlx::query_as("SELECT folder_id,favorite FROM note_organization WHERE note_id=?")
                .bind(new)
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(row.1, 1);
        let parent: Option<String> = sqlx::query_scalar("SELECT parent_id FROM folders WHERE id=?")
            .bind(row.0)
            .fetch_one(&p)
            .await
            .unwrap();
        assert!(parent.is_some());
        let link: (String, String) =
            sqlx::query_as("SELECT source_note_id,target_note_id FROM note_links WHERE id=?")
                .bind(mapped(&req["mapping"], "note_links", "link1").unwrap())
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(link, (new.into(), new.into()));
        let deleted: Option<String> = sqlx::query_scalar("SELECT deleted_at FROM notes WHERE id=?")
            .bind(new)
            .fetch_one(&p)
            .await
            .unwrap();
        assert!(deleted.is_some());
        p.close().await;
        // Windows can briefly retain a database handle after pool shutdown under
        // parallel test load. Retry only sharing/lock violations; keep all
        // business assertions above and fail if the fixture remains locked.
        for attempt in 0..40 {
            match fs::remove_dir_all(&d) {
                Ok(()) => break,
                Err(error)
                    if cfg!(windows)
                        && matches!(error.raw_os_error(), Some(32) | Some(33))
                        && attempt < 39 =>
                {
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
                Err(error) => panic!("test database cleanup failed: {error}"),
            }
        }
    });
}

#[test]
fn strict_nullable_dates_metadata_and_count_capacity_boundaries() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let v = base(&p).await;
        for date in [
            "2026-02-30T00:00:00Z",
            "2026-13-01T00:00:00Z",
            "2026-10-18T24:00:00Z",
            "2026-10-18T00:61:00Z",
            "2026-10-18T00:00:00.Z",
            "2026-10-18T00:00:00+08:00",
        ] {
            let mut b = v.clone();
            b["createdAt"] = json!(date);
            assert!(fmt::validate(&b).is_err(), "{date}");
        }
        for date in ["2024-02-29T23:59:59Z", "2026-10-18T00:00:00.123456789Z"] {
            let mut b = v.clone();
            b["createdAt"] = json!(date);
            fmt::validate(&b).unwrap();
        }
        let mut b = v.clone();
        b["tables"]["note_versions"][0]["note_id"] = Value::Null;
        assert!(fmt::validate(&b).is_err());
        let mut b = v.clone();
        b["tables"]["note_history_state"] = json!([]);
        assert!(fmt::validate(&b).is_err());
        let mut b = v.clone();
        b["tables"]["note_versions"][0]["content_hash"] = json!("a".repeat(64));
        assert!(fmt::validate(&b).is_err());
        let mut b = v.clone();
        b["tables"]["notes"] = json!(vec![rows(&v, "notes").unwrap()[0].clone(); 10001]);
        assert!(fmt::validate(&b).unwrap_err().contains("数量超限"));
        let mut b = v.clone();
        b["tables"]["note_versions"] =
            json!(vec![rows(&v, "note_versions").unwrap()[0].clone(); 50001]);
        assert!(fmt::validate(&b).unwrap_err().contains("数量超限"));
        let mut b = v.clone();
        add_asset(&mut b, b"x", 1);
        b["tables"]["asset_records"][0]["size_bytes"] = json!(fmt::FILE_LIMIT);
        fmt::validate(&b).unwrap();
        b["tables"]["asset_records"][0]["size_bytes"] = json!(fmt::FILE_LIMIT + 1);
        assert!(fmt::validate(&b).is_err());
        let mut b = v.clone();
        add_asset(&mut b, b"x", 1);
        b["tables"]["asset_records"] =
            json!(vec![rows(&b, "asset_records").unwrap()[0].clone(); 4097]);
        assert!(fmt::validate(&b).unwrap_err().contains("数量超限"));
        let mut file = File::create(d.join("huge-header")).unwrap();
        file.write_all(fmt::MAGIC).unwrap();
        file.write_all(&(fmt::META_LIMIT + 1).to_be_bytes())
            .unwrap();
        file.write_all(&[b'a'; 64]).unwrap();
        drop(file);
        assert!(fmt::read_header(&mut open(&d.join("huge-header")).unwrap()).is_err());
        let file = File::create(d.join("huge-total")).unwrap();
        file.set_len(fmt::TOTAL_LIMIT + 1).unwrap();
        drop(file);
        assert!(fmt::verify_archive(&mut open(&d.join("huge-total")).unwrap()).is_err());
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}

#[cfg(windows)]
#[test]
fn selected_file_is_pinned_against_post_preflight_write_and_directory_junctions_are_rejected() {
    let d = dir();
    let path = d.join("package");
    fs::write(&path, b"original").unwrap();
    let held = open(&path).unwrap();
    assert!(OpenOptions::new().write(true).open(&path).is_err());
    assert!(fs::remove_file(&path).is_err());
    drop(held);
    let actual = d.join("real");
    fs::create_dir(&actual).unwrap();
    let junction = d.join("junction");
    // cmd's mklink creates only this verified temporary junction; cleanup remains native Rust.
    let status = std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(&junction)
        .arg(&actual)
        .output()
        .unwrap();
    assert!(status.status.success());
    assert!(crate::document_export::pin_directory(&junction).is_err());
    fs::remove_dir(&junction).unwrap();
    fs::remove_dir_all(d).unwrap();
}

#[test]
fn fixed_reused_legacy_asset_survives_restore_and_concurrent_target_change_is_rejected() {
    tauri::async_runtime::block_on(async {
        let d = dir();
        let p = database(&d).await;
        let mut v = base(&p).await;
        let bytes = b"portable existing legacy material";
        let (asset, storage) = add_asset(&mut v, bytes, 1);
        let logical = "50000000-0000-4000-8000-000000000001";
        v["tables"]["bindings"] = json!([{"id":logical,"note_id":NOTE,"asset_id":asset,"name":"legacy.txt","sha256":digest(bytes),"size":bytes.len(),"mime":"text/plain","kind":"text"}]);
        let source_assets = d.join("assets");
        fs::create_dir(&source_assets).unwrap();
        fs::write(source_assets.join(format!("{storage}.bin")), bytes).unwrap();
        let target = d.join("target");
        fs::create_dir(&target).unwrap();
        let dest = database(&target).await;
        let target_assets = target.join("assets");
        fs::create_dir(&target_assets).unwrap();
        let existing = "60000000-0000-4000-8000-000000000001";
        let stored = "60000000-0000-4000-8000-000000000002";
        fs::write(target_assets.join(format!("{stored}.bin")), bytes).unwrap();
        sqlx::query("INSERT INTO asset_records(id,original_file_name,source,sha256,mime_type,kind,size_bytes) VALUES(?,'existing.txt',?,?,'text/plain','text',?)").bind(existing).bind(format!("mosaicmind-asset://{stored}")).bind(digest(bytes)).bind(bytes.len() as i64).execute(&dest).await.unwrap();
        let req = intent(&dest, &target, &v).await;
        assert_eq!(req["assets"][&asset]["reuse"], true);
        assert_eq!(req["mapping"]["asset_records"][&asset], existing);
        let cache = target.join("cache");
        fs::create_dir(&cache).unwrap();
        archive(
            &cache.join(format!("{OP}.package")),
            &v,
            None,
            &source_assets,
            &AtomicBool::new(false),
        )
        .unwrap();
        restore_files(&cache, &target, OP, &req, &v, &AtomicBool::new(false), None).unwrap();
        sqlx::query("UPDATE asset_records SET size_bytes=size_bytes+1 WHERE id=?")
            .bind(existing)
            .execute(&dest)
            .await
            .unwrap();
        assert!(commit(&dest, &target, &req, &v, None).await.is_err());
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM notes")
            .fetch_one(&dest)
            .await
            .unwrap();
        assert_eq!(count, 0);
        sqlx::query("UPDATE asset_records SET size_bytes=size_bytes-1 WHERE id=?")
            .bind(existing)
            .execute(&dest)
            .await
            .unwrap();
        commit(&dest, &target, &req, &v, None).await.unwrap();
        let owned: i64 = sqlx::query_scalar("SELECT owned_asset FROM document_backup_resources")
            .fetch_one(&dest)
            .await
            .unwrap();
        assert_eq!(owned, 0); // Merely attaching this old material cannot revoke its original library analysis.
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM asset_records")
            .fetch_one(&dest)
            .await
            .unwrap();
        assert_eq!(count, 1);
        assert_eq!(
            fs::read(target_assets.join(format!("{stored}.bin"))).unwrap(),
            bytes
        );
        dest.close().await;
        p.close().await;
        fs::remove_dir_all(d).unwrap();
    });
}

#[test]
fn durable_unresolved_or_unknown_restore_blocks_new_native_tasks() {
    tauri::async_runtime::block_on(async {
        let root = dir();
        let p = database(&root).await;
        let v = base(&p).await;
        let intent = intent(&p, &root, &v).await;
        publish_intent(&root, OP, &intent).unwrap();
        let next = "30000000-0000-4000-8000-000000000001";
        assert!(guard_new_task(&p, &root, next, "isolated").await.is_err());
        assert!(guard_new_task(&p, &root, OP, "isolated").await.is_err());
        let result = commit(&p, &root, &intent, &v, None).await.unwrap();
        assert!(guard_new_task(&p, &root, next, "isolated").await.is_ok());
        sqlx::raw_sql("ALTER TABLE document_backup_restores RENAME TO receipts_offline")
            .execute(&p)
            .await
            .unwrap();
        assert!(guard_new_task(&p, &root, next, "isolated").await.is_err());
        sqlx::raw_sql("ALTER TABLE receipts_offline RENAME TO document_backup_restores")
            .execute(&p)
            .await
            .unwrap();
        assert_eq!(commit(&p, &root, &intent, &v, None).await.unwrap(), result);
        p.close().await;
        fs::remove_dir_all(root).unwrap();
    });
}

#[test]
fn v3_trash_preserves_every_retained_version_without_inventing_pruned_history() {
    tauri::async_runtime::block_on(async {
        let root = dir();
        let p = database(&root).await;
        let d = seed_map(&p).await;
        for n in 3..26 {
            let request=json!({"operationId":format!("retention-{n}"),"mapId":"synthetic-map","sessionId":"synthetic","localVersion":n,"expectedRevision":n,"kind":if n==25{"trash"}else{"save"},"snapshot":d}).to_string();
            crate::mindmap::commit(&p, &request, &digest(request.as_bytes()))
                .await
                .unwrap();
        }
        let mut v = snapshot(&p).await.unwrap();
        check_all(&mut v);
        assert_eq!(rows(&v, "mindmap_versions").unwrap().len(), 20);
        assert!(!rows(&v, "mindmap_documents").unwrap()[0]["deleted_at"].is_null());
        let intent = intent(&p, &root, &v).await;
        let r = commit(&p, &root, &intent, &v, None).await.unwrap();
        assert_eq!(r["mindmapHistory"], 20);
        let target = s(&r["mapping"]["mindmap_documents"], "synthetic-map").unwrap();
        let versions: Vec<i64> = sqlx::query_scalar(
            "SELECT revision FROM mindmap_versions WHERE map_id=? ORDER BY revision",
        )
        .bind(target)
        .fetch_all(&p)
        .await
        .unwrap();
        assert_eq!(versions, (7..=26).collect::<Vec<_>>());
        let deleted: Option<String> =
            sqlx::query_scalar("SELECT deleted_at FROM mindmap_documents WHERE id=?")
                .bind(target)
                .fetch_one(&p)
                .await
                .unwrap();
        assert!(deleted.is_some());
        p.close().await;
        fs::remove_dir_all(root).unwrap();
    });
}
