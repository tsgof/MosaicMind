// Real SQLite transactions, receipt lookup, file bytes and v4 restore, on synthetic storage only.
use super::*;
const BOARD: &str = "40000000-0000-4000-8000-000000000001";
const SESSION: &str = "40000000-0000-4000-8000-000000000002";
fn document() -> Value { json!({"format":"mosaicmind-whiteboard","formatVersion":1,"engine":"drawnix-0.4.0-0/plait-0.89.2","id":BOARD,"projectId":null,"title":"真实白板事务","elements":[],"viewport":{"zoom":1},"theme":{"themeColorMode":"default"}}) }
async fn save(p:&SqlitePool,d:&Value,rev:u64,kind:&str,op:&str)->Result<Value,String>{
 let r=json!({"operationId":op,"documentId":BOARD,"sessionId":SESSION,"expectedRevision":rev,"localVersion":rev+1,"kind":kind,"snapshot":d}).to_string();
 crate::whiteboard::commit(p,&r,&digest(r.as_bytes())).await
}
#[test]
fn native_whiteboard_cas_original_receipt_reopen_and_atomic_rollback(){tauri::async_runtime::block_on(async{
 let root=dir();let p=database(&root).await;let mut d=document();
 let created=save(&p,&d,0,"create",OP).await.unwrap();assert_eq!(created,save(&p,&d,0,"create",OP).await.unwrap());
 d["title"]=json!("另一请求");assert!(save(&p,&d,0,"create",OP).await.unwrap_err().contains("operation_reused"));
 assert!(save(&p,&d,0,"save","40000000-0000-4000-8000-000000000003").await.unwrap_err().contains("conflict"));
 let (a,b)=tokio::join!(save(&p,&d,1,"save","40000000-0000-4000-8000-000000000004"),save(&p,&d,1,"save","40000000-0000-4000-8000-000000000005"));assert_ne!(a.is_ok(),b.is_ok());
 sqlx::query("CREATE TRIGGER fail_board_history BEFORE INSERT ON whiteboard_versions WHEN NEW.revision=3 BEGIN SELECT RAISE(ABORT,'synthetic disk failure'); END").execute(&p).await.unwrap();
 assert!(save(&p,&d,2,"save","40000000-0000-4000-8000-000000000006").await.is_err());
 assert_eq!(sqlx::query_scalar::<_,i64>("SELECT revision FROM whiteboard_documents WHERE id=?").bind(BOARD).fetch_one(&p).await.unwrap(),2);
 assert_eq!(sqlx::query_scalar::<_,i64>("SELECT count(*) FROM whiteboard_operations").fetch_one(&p).await.unwrap(),2);
 p.close().await;let p=database_reopen(&root).await;assert_eq!(crate::whiteboard::lookup(&p,OP,created["requestHash"].as_str().unwrap()).await.unwrap(),Some(created));
 assert_eq!(sqlx::query_scalar::<_,i64>("SELECT count(*) FROM whiteboard_versions").fetch_one(&p).await.unwrap(),2);
 p.close().await;
 // Windows can retain SQLite's just-closed WAL handle for a scheduler tick.
 for n in 0..20 { match fs::remove_dir_all(&root) { Ok(()) => break, Err(e) if n == 19 => panic!("synthetic cleanup: {e}"), Err(_) => tokio::time::sleep(std::time::Duration::from_millis(50)).await } }
});}
#[test]
fn whiteboard_v4_backup_preserves_versions_images_ids_and_original_notes_maps(){tauri::async_runtime::block_on(async{
 let root=dir();let p=database(&root).await;base(&p).await;seed_map(&p).await;
 let mut d=document();save(&p,&d,0,"create",OP).await.unwrap();
 // An actual PNG fixture; publication and restore verify its exact bytes/SHA.
 use base64::Engine;
 let bytes=base64::engine::general_purpose::STANDARD.decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=").unwrap();
 let image="40000000-0000-4000-8000-000000000007";let hash=digest(&bytes);fs::create_dir(root.join("assets")).unwrap();fs::write(root.join("assets").join(format!("{image}.bin")),&bytes).unwrap();
 let file=json!({"storageId":image,"name":"合成.png","source":format!("mosaicmind-asset://{image}"),"sha256":hash,"size":bytes.len(),"mime":"image/png","kind":"image","dimensions":{"width":1,"height":1}});
 crate::whiteboard_resources::attach(&p,BOARD,&file).await.unwrap();
 d["elements"]=json!([
 {"id":"root","type":"mindmap","points":[[0,0]],"data":{"topic":{"children":[{"text":"根主题"}]}},"children":[{"id":"child","type":"mind_child","data":{"topic":{"children":[{"text":"子主题"}]}},"children":[]}]},
 {"id":"shape","type":"geometry","shape":"rectangle","points":[[300,0],[480,80]],"fill":"#b8e6d8"},
 {"id":"edge","type":"arrow-line","shape":"straight","points":[[0,0],[300,0]],"source":{"marker":"none"},"target":{"boundId":"shape","connection":[0,0.5],"marker":"arrow"},"texts":[]},
 {"id":"image","type":"image","points":[[300,100],[400,200]],"url":format!("mosaicmind-resource://{image}")}
 ]);save(&p,&d,1,"save","40000000-0000-4000-8000-000000000008").await.unwrap();
 save(&p,&d,2,"trash","40000000-0000-4000-8000-000000000009").await.unwrap();
 let mut v=snapshot(&p).await.unwrap();v["version"]=json!(4);v["tables"].as_object_mut().unwrap().remove("navigation_bookmarks");check_all(&mut v);assert_eq!(v["version"],4);fmt::validate(&v).unwrap();
 let archive_path=root.join("boards.mmbk");archive(&archive_path,&v,None,&root.join("assets"),&AtomicBool::new(false)).unwrap();assert_eq!(&fs::read(&archive_path).unwrap()[..8],fmt::MAGIC_V4);
 let(decoded,_)=selected(&mut open(&archive_path).unwrap()).unwrap();assert_eq!(decoded,v);
 let dest_root=root.join("target");fs::create_dir(&dest_root).unwrap();let dest=database(&dest_root).await;let req=intent(&dest,&dest_root,&v).await;
 let cache=dest_root.join("cache");fs::create_dir(&cache).unwrap();fs::copy(archive_path,cache.join(format!("{OP}.package"))).unwrap();restore_files(&cache,&dest_root,OP,&req,&v,&AtomicBool::new(false),None).unwrap();
 let receipt=commit(&dest,&dest_root,&req,&v,None).await.unwrap();assert_eq!(receipt["whiteboards"],1);assert_eq!(receipt["whiteboardHistory"],3);assert_eq!(receipt["mindmaps"],1);assert_eq!(receipt,commit(&dest,&dest_root,&req,&v,None).await.unwrap());
 let new=mapped(&req["mapping"],"whiteboard_documents",BOARD).unwrap();let raw:String=sqlx::query_scalar("SELECT snapshot_json FROM whiteboard_documents WHERE id=?").bind(new).fetch_one(&dest).await.unwrap();let restored:Value=serde_json::from_str(&raw).unwrap();assert_eq!(restored["elements"][0]["children"][0]["id"],"child");assert_ne!(restored["elements"][3]["url"],d["elements"][3]["url"]);
 let resource=restored["elements"][3]["url"].as_str().unwrap().strip_prefix("mosaicmind-resource://").unwrap();let (source,_,actual_hash,size)=crate::resource_files::resolve_in(&dest,new,resource).await.unwrap();assert_eq!(actual_hash,hash);assert_eq!(size,bytes.len() as i64);let storage=source.strip_prefix("mosaicmind-asset://").unwrap();assert_eq!(fs::read(dest_root.join("assets").join(format!("{storage}.bin"))).unwrap(),bytes);
 assert!(crate::resource_files::resolve_in(&dest,BOARD,resource).await.is_err());
 // Destructive negative control: dropping the image grant must make acceptance fail.
 let mut broken=v.clone();broken["tables"]["whiteboard_resources"]=json!([]);assert!(fmt::validate(&broken).is_err());
 dest.close().await;p.close().await;fs::remove_dir_all(root).unwrap();
});}

#[test]
fn whiteboard_effect_checkpoint_and_task_receipt_commit_or_rollback_together(){tauri::async_runtime::block_on(async{
 let root=dir();let p=database(&root).await;let base=document();save(&p,&base,0,"create",OP).await.unwrap();let mut draft=base.clone();draft["title"]=json!("AI retained draft");
 let c=json!({"sessionId":SESSION,"generation":1,"record":{"document":draft,"revision":1,"deletedAt":null},"baseline":base,"localVersion":2,"savedVersion":1,"pending":null,"recoveryHold":false});
 let task=json!({"operationId":OP,"principal":"synthetic","projectId":null,"documentId":BOARD,"request":"{}","result":{"version":1,"operationId":OP,"state":"applied","data":{"snapshot":{"sessionId":SESSION,"localVersion":2}}}});
 sqlx::query("CREATE TRIGGER fail_effect BEFORE INSERT ON whiteboard_tasks BEGIN SELECT RAISE(ABORT,'synthetic receipt disk failure'); END").execute(&p).await.unwrap();
 assert!(crate::whiteboard::checkpoint_with_task(&p,&c,Some(&task)).await.is_err());
 assert_eq!(sqlx::query_scalar::<_,i64>("SELECT count(*) FROM whiteboard_checkpoints").fetch_one(&p).await.unwrap(),0);
 sqlx::query("DROP TRIGGER fail_effect").execute(&p).await.unwrap();crate::whiteboard::checkpoint_with_task(&p,&c,Some(&task)).await.unwrap();
 assert_eq!(sqlx::query_scalar::<_,i64>("SELECT count(*) FROM whiteboard_tasks").fetch_one(&p).await.unwrap(),1);
 assert!(crate::whiteboard::checkpoint_with_task(&p,&c,Some(&task)).await.unwrap_err().contains("stale_checkpoint"));
 p.close().await;fs::remove_dir_all(root).unwrap();
});}
