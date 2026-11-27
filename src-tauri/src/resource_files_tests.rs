use super::*;

#[cfg(test)]
mod tests {
    use super::*;
    fn png(width:u32,height:u32)->Vec<u8>{let mut out=Cursor::new(Vec::new());image::DynamicImage::new_rgb8(width,height).write_to(&mut out,image::ImageFormat::Png).unwrap();out.into_inner()}
    #[test]fn signatures_and_full_decode(){let bytes=png(2,3);assert_eq!(inspect(&bytes,"中文 🧩 [x].png").unwrap()["dimensions"]["height"],3);assert!(inspect(&bytes,"fake.jpg").is_err());assert!(inspect(&bytes[..bytes.len()/2],"broken.png").is_err());for name in ["x.svg","x.html","x.exe","../x.png"]{assert!(inspect(&bytes,name).is_err());}}
    #[test]fn dimensions_before_pixel_decode(){assert!(inspect(&png(8193,1),"wide.png").unwrap_err().contains("8192"));assert!(inspect(&png(4001,4000),"pixels.png").unwrap_err().contains("像素"));}
    #[test]fn passive_attachments(){assert_eq!(inspect("中文 🧩".as_bytes(),"file.txt").unwrap()["kind"],"text");for bytes in [b"MZevil".as_slice(),b"<html>active",b"\xff",b"a\0b",b""]{assert!(inspect(bytes,"fake.txt").is_err());}assert!(inspect(b"fake","a.pdf").is_err());assert!(inspect(b"%PDF-1.7\n","a.pdf").is_ok());assert!(inspect(b"PK\x03\x04data","a.zip").is_ok());}
    #[test]fn grant_limits_identity_and_read_only(){let root=std::env::temp_dir().join(format!("mosaicmind-resource-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let path=root.join("中文.txt");fs::write(&path,b"original").unwrap();let mut grants=HashMap::new();assert_eq!(authorize(vec![path.clone(),path.clone(),root.join("missing")],&mut grants).unwrap().len(),2);assert_eq!(read_bounded(&path,FILE_LIMIT).unwrap(),b"original");assert!(read_bounded(&root.join("../secret"),FILE_LIMIT).is_err());assert!(valid_id("../../secret").is_err());assert!(authorize(vec![path.clone();17],&mut grants).is_err());assert_eq!(fs::read(path).unwrap(),b"original");fs::remove_dir_all(root).unwrap();}
    #[test]fn jpeg_real_type_and_wrong_extension(){let mut out=Cursor::new(Vec::new());image::DynamicImage::new_rgb8(4,3).write_to(&mut out,image::ImageFormat::Jpeg).unwrap();let bytes=out.into_inner();assert_eq!(inspect(&bytes,"照片.jpeg").unwrap()["mime"],"image/jpeg");assert!(inspect(&bytes,"fake.png").is_err());assert!(inspect(&bytes[..30],"broken.jpg").is_err());}
    #[test]fn animation_png_rejected(){let mut bytes=png(1,1);bytes.splice(33..33,[0,0,0,0,b'a',b'c',b'T',b'L',0,0,0,0]);assert!(inspect(&bytes,"animation.png").unwrap_err().contains("动画"));}
    #[test]fn prepared_size_matches_native_reservation(){assert!(exact_size(12,12).is_ok());assert!(exact_size(13,12).is_err());assert!(exact_size(11,12).is_err());}
    #[cfg(windows)]#[test]fn explicit_copy_never_overwrites(){let root=std::env::temp_dir().join(format!("mosaicmind-resource-copy-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let target=root.join("副本 🧩.txt");assert!(write_copy(b"exact bytes",&target).unwrap());assert_eq!(fs::read(&target).unwrap(),b"exact bytes");assert!(write_copy(b"overwrite",&target).is_err());assert_eq!(fs::read(&target).unwrap(),b"exact bytes");fs::remove_dir_all(root).unwrap();}
    #[test]fn empty_large_files_batch_budget_and_same_names(){let root=std::env::temp_dir().join(format!("mosaicmind-resource-budgets-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let mut paths=vec![];for n in 0..5{let dir=root.join(n.to_string());fs::create_dir_all(&dir).unwrap();let file=dir.join("同名.png");File::create(&file).unwrap().set_len(FILE_LIMIT).unwrap();paths.push(file);}let mut grants=HashMap::new();let results=authorize(paths,&mut grants).unwrap();assert_eq!(results.iter().filter(|r|r["error"].is_null()).count(),4);let empty=root.join("empty.txt");File::create(&empty).unwrap();assert!(authorize(vec![empty],&mut grants).unwrap()[0]["error"].is_string());let huge=root.join("huge.png");File::create(&huge).unwrap().set_len(FILE_LIMIT+1).unwrap();assert!(read_bounded(&huge,FILE_LIMIT).is_err());fs::remove_dir_all(root).unwrap();}
    #[tokio::test]
    async fn automatic_preview_resolves_only_image_bindings_before_file_io() {
        let db = sqlx::SqlitePool::connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql("CREATE TABLE asset_records(id TEXT, source TEXT); \
            CREATE TABLE document_resource_bindings(id TEXT, note_id TEXT, asset_id TEXT, name TEXT, sha256 TEXT, size INTEGER, mime TEXT, kind TEXT); \
            CREATE TABLE whiteboard_resource_bindings AS SELECT * FROM document_resource_bindings;")
            .execute(&db).await.unwrap();
        let note = "11111111-1111-4111-8111-111111111111";
        let other = "11111111-1111-4111-8111-222222222222";
        let id = "11111111-1111-4111-8111-333333333333";
        sqlx::query("INSERT INTO asset_records VALUES ('asset','unused-synthetic-path')").execute(&db).await.unwrap();
        sqlx::query("INSERT INTO document_resource_bindings VALUES (?,?,'asset','sample.mp4','hash',1,'video/mp4','attachment')")
            .bind(id).bind(note).execute(&db).await.unwrap();
        assert!(resolve_in(&db, note, id).await.is_ok());
        assert!(access::resolve_binding_in(&db, note, id, true).await.is_err());
        sqlx::query("UPDATE document_resource_bindings SET kind='image', mime='image/png'").execute(&db).await.unwrap();
        assert!(access::resolve_binding_in(&db, note, id, true).await.is_ok());
        assert!(access::resolve_binding_in(&db, other, id, true).await.is_err());
    }
    #[cfg(windows)]#[test]fn resource_junctions_and_changed_handles_are_refused(){let root=std::env::temp_dir().join(format!("mosaicmind-resource-junction-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let actual=root.join("actual");fs::create_dir(&actual).unwrap();let file=actual.join("a.txt");fs::write(&file,"body").unwrap();let junction=root.join("junction");assert!(std::process::Command::new("cmd").args(["/c","mklink","/J"]).arg(&junction).arg(&actual).output().unwrap().status.success());assert!(read_bounded(&junction.join("a.txt"),FILE_LIMIT).is_err());let held=open_selected(&file).unwrap();assert!(OpenOptions::new().write(true).open(&file).is_err());drop(held);fs::remove_dir(junction).unwrap();fs::remove_dir_all(root).unwrap();}
}
