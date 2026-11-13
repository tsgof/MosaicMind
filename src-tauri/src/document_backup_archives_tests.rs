use super::*;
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
