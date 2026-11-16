use super::*;
fn bookmark_request(id: &str, op: &str, expected: u64, label: &str, deleted: bool) -> Value {
    json!({"operationId":op,"principal":"synthetic-local","projectId":null,"expectedRevision":1,"intent":format!("intent-{op}-{label}"),"noteId":NOTE,"expectedVersion":expected,
        "bookmark":{"id":id,"noteId":NOTE,"label":label,"version":expected+1,"deleted":deleted,
        "anchor":{"snapshot":{"noteId":NOTE,"sessionId":"40000000-0000-4000-8000-000000000001","localVersion":0,"revision":1,"sourceHash":digest(b"exact-source")},
        "start":0,"end":2,"quote":"首行","before":"","after":"  \r\n","unique":true}}})
}
#[test]
fn navigation_atomic_receipts_cas_reopen_trash_and_v5_backup() {
    tauri::async_runtime::block_on(async {
        let root = dir();
        let p = database(&root).await;
        base(&p).await;
        let id = "50000000-0000-4000-8000-000000000001";
        let request = bookmark_request(
            id,
            "60000000-0000-4000-8000-000000000001",
            0,
            "首行书签",
            false,
        );
        let raw = request.to_string();
        let first = crate::navigation_bookmarks::mutate(&p, &raw).await.unwrap();
        assert_eq!(first["label"], "首行书签");
        assert_eq!(
            first,
            crate::navigation_bookmarks::mutate(&p, &raw).await.unwrap()
        );
        let mut changed = request.clone();
        changed["bookmark"]["label"] = json!("不同参数");
        assert_eq!(
            crate::navigation_bookmarks::mutate(&p, &changed.to_string())
                .await
                .unwrap_err(),
            "idempotency_conflict"
        );
        let conflict =
            bookmark_request(id, "60000000-0000-4000-8000-000000000002", 0, "过期", false);
        assert_eq!(
            crate::navigation_bookmarks::mutate(&p, &conflict.to_string())
                .await
                .unwrap_err(),
            "conflict"
        );
        // Failure after the bookmark write must roll back both rows.
        sqlx::raw_sql("CREATE TRIGGER reject_navigation_receipt BEFORE INSERT ON navigation_bookmark_operations BEGIN SELECT RAISE(ABORT,'synthetic disk failure'); END;").execute(&p).await.unwrap();
        let second = bookmark_request(id, "60000000-0000-4000-8000-000000000003", 1, "更新", false);
        assert!(crate::navigation_bookmarks::mutate(&p, &second.to_string())
            .await
            .is_err());
        let version: i64 =
            sqlx::query_scalar("SELECT version FROM navigation_bookmarks WHERE id=?")
                .bind(id)
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(version, 1);
        sqlx::raw_sql("DROP TRIGGER reject_navigation_receipt")
            .execute(&p)
            .await
            .unwrap();
        p.close().await;
        let p = database_reopen(&root).await;
        assert_eq!(
            first,
            crate::navigation_bookmarks::mutate(&p, &raw).await.unwrap()
        );
        sqlx::query("UPDATE notes SET deleted_at='2026-11-16T00:00:00.000Z' WHERE id=?")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        assert!(crate::navigation_bookmarks::mutate(&p, &second.to_string())
            .await
            .is_err());
        let mut v = snapshot(&p).await.unwrap();
        check_all(&mut v);
        assert_eq!(v["version"], 5);
        fmt::validate(&v).unwrap();
        assert_eq!(rows(&v, "navigation_bookmarks").unwrap().len(), 1);
        let archive_path = root.join("navigation-v5.mmbk");
        archive(&archive_path, &v, None, &root, &AtomicBool::new(false)).unwrap();
        assert_eq!(&fs::read(&archive_path).unwrap()[..8], fmt::MAGIC_V5);
        let (decoded, _) = selected(&mut open(&archive_path).unwrap()).unwrap();
        assert_eq!(decoded, v);
        let dest_root = root.join("target");
        fs::create_dir(&dest_root).unwrap();
        let dest = database(&dest_root).await;
        let req = intent(&dest, &dest_root, &v).await;
        let result = commit(&dest, &dest_root, &req, &v, None).await.unwrap();
        assert_eq!(
            result,
            commit(&dest, &dest_root, &req, &v, None).await.unwrap()
        );
        let restored = s(&req["mapping"]["navigation_bookmarks"], id).unwrap();
        let record: String =
            sqlx::query_scalar("SELECT record_json FROM navigation_bookmarks WHERE id=?")
                .bind(restored)
                .fetch_one(&dest)
                .await
                .unwrap();
        let b: Value = serde_json::from_str(&record).unwrap();
        assert_eq!(b["noteId"], req["mapping"]["notes"][NOTE]);
        assert_eq!(b["anchor"]["snapshot"]["noteId"], b["noteId"]);
        assert_eq!(b["anchor"]["quote"], "首行");
        let mut malformed = v.clone();
        malformed["tables"]["navigation_bookmarks"][0]["note_id"] = json!("missing-owner");
        assert!(fmt::validate(&malformed).is_err());
        // Restore from trash retains metadata; hard deletion cascades the bookmark only.
        sqlx::query("UPDATE notes SET deleted_at=NULL WHERE id=?")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        crate::navigation_bookmarks::mutate(&p, &second.to_string())
            .await
            .unwrap();
        sqlx::query("DELETE FROM note_versions WHERE note_id=?")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        sqlx::query("DELETE FROM note_history_state WHERE note_id=?")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        sqlx::query("DELETE FROM notes WHERE id=?")
            .bind(NOTE)
            .execute(&p)
            .await
            .unwrap();
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM navigation_bookmarks")
            .fetch_one(&p)
            .await
            .unwrap();
        assert_eq!(count, 0);
        let receipts: i64 =
            sqlx::query_scalar("SELECT count(*) FROM navigation_bookmark_operations")
                .fetch_one(&p)
                .await
                .unwrap();
        assert_eq!(receipts, 2);
        dest.close().await;
        p.close().await;
        fs::remove_dir_all(root).unwrap();
    });
}
async fn database_reopen(root: &Path) -> SqlitePool {
    SqlitePoolOptions::new()
        .max_connections(3)
        .connect_with(
            SqliteConnectOptions::new()
                .filename(root.join("mosaicmind.db"))
                .foreign_keys(true),
        )
        .await
        .unwrap()
}
