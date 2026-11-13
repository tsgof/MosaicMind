use super::*;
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
