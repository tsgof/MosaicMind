use super::*;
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

#[test]
fn v3_mixed_roundtrip_history_background_mapping_idempotency_and_reopen() {
    tauri::async_runtime::block_on(async {
        let root = dir();
        let p = database(&root).await;
        base(&p).await;
        let original = seed_map(&p).await;
        let mut v = snapshot(&p).await.unwrap();
        v["tables"].as_object_mut().unwrap().remove("navigation_bookmarks");
        // Keep this a real legacy v3 package even though current snapshots are v4.
        v["version"] = json!(3);
        for (table, _) in crate::whiteboard_backup::TABLES { v["tables"].as_object_mut().unwrap().remove(*table); }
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
        for attempt in 0..100 {
            match fs::remove_dir_all(&root) {
                Ok(()) => break,
                Err(error) if cfg!(windows) && matches!(error.raw_os_error(), Some(32) | Some(33)) && attempt < 99 => {
                    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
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
