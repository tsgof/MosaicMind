//! Immutable generations, synced before atomic no-replace publication. No caller paths.
use std::{fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::Manager;
const LIMIT: u64 = 32 * 1024 * 1024;
const TOTAL: u64 = 256 * 1024 * 1024;
const SESSIONS: usize = 64;

fn id(v: &Value) -> Result<&str, String> {
    let s = v.as_str().ok_or("草稿身份无效")?;
    crate::resource_files::valid_id(s)?;
    Ok(s)
}
fn number(v: &Value) -> Result<u64, String> { v.as_u64().filter(|n| *n <= 9_007_199_254_740_991).ok_or("草稿代次无效".into()) }
fn fields(v: &Value, required: &[&str], optional: &[&str]) -> Result<(), String> {
    let object=v.as_object().ok_or("草稿结构无效")?;
    if required.iter().any(|key|!object.contains_key(*key)) || object.keys().any(|key|!required.contains(&key.as_str())&&!optional.contains(&key.as_str())) {return Err("草稿字段缺失或无法识别".into());}
    Ok(())
}
fn draft(v: &Value) -> Result<(), String> {
    fields(v,&["title","content"],&["projectId"])?;
    fields(&v["content"],&["format","schemaVersion","source","textFormat"],&[])?;
    fields(&v["content"]["textFormat"],&["encoding","bom","eol"],&[])?;
    if !v.is_object() || v["title"].as_str().is_none_or(|s|s.encode_utf16().count()>200) ||
       v["content"]["format"]!="markdown" || v["content"]["schemaVersion"]!=1 || !v["content"]["source"].is_string() ||
       v["content"]["textFormat"]["encoding"]!="utf-8" || !v["content"]["textFormat"]["bom"].is_boolean() ||
       !["lf","crlf"].contains(&v["content"]["textFormat"]["eol"].as_str().unwrap_or("")) {
        return Err("草稿正文格式无效".into());
    }
    if !v["projectId"].is_null() { id(&v["projectId"])?; }
    Ok(())
}
fn validate(v: &Value) -> Result<(), String> {
    fields(v,&["schemaVersion","sessionId","noteId","generation","createdAt","projectId","baseRevision","localVersion","committedVersion","draft","pending","updatedAt","ignored","supersedes"],&[])?;
    if v["schemaVersion"]!=1 { return Err("不支持的草稿格式版本".into()); }
    id(&v["sessionId"])?; id(&v["noteId"])?;
    if !v["projectId"].is_null() {id(&v["projectId"])?;}
    if !v["supersedes"].is_null() {id(&v["supersedes"])?;}
    let local=number(&v["localVersion"])?;
    let committed=number(&v["committedVersion"])?;
    if number(&v["generation"])?==0 || number(&v["baseRevision"])?==0 || committed>local ||
       !v["createdAt"].is_string() || !v["ignored"].is_boolean() || v.get("pending").is_none() || v.get("supersedes").is_none() {
        return Err("草稿元数据无效".into());
    }
    number(&v["updatedAt"])?; draft(&v["draft"])?;
    if v["draft"]["projectId"]!=v["projectId"] {return Err("草稿项目不匹配".into());}
    let p=&v["pending"];
    if !p.is_null() {
        fields(p,&["id","draft","revision","version","operationId"],&["historyRestore"])?;
        if let Some(h)=p.get("historyRestore") {
            fields(h,&["versionId","revision","createdAt","projectId","raw"],&[])?;
            if h["versionId"].as_str().is_none_or(|s|s.is_empty()||s.len()>64) || number(&h["revision"])?==0 ||
                !h["createdAt"].is_string() || h["projectId"]!=v["projectId"] || h["raw"].as_str().is_none_or(|s|s.len()>16_000_000) {
                return Err("历史恢复意图无效".into());
            }
        }
        id(&p["operationId"])?; draft(&p["draft"])?;
        if p["id"]!=v["noteId"] || p["revision"]!=v["baseRevision"] || p["draft"]["projectId"]!=v["projectId"] ||
           number(&p["version"])? > local || number(&p["version"])? <= committed {return Err("提交意图与草稿不匹配".into());}
    }
    Ok(())
}
fn safe(path: &Path) -> Result<(), String> {
    if !path.is_absolute(){return Err("草稿目录无效".into());}
    let mut current=PathBuf::new();
    for component in path.components(){
        current.push(component);
        if matches!(component,std::path::Component::ParentDir|std::path::Component::CurDir){return Err("草稿路径无效".into());}
        if !matches!(component,std::path::Component::Normal(_)){continue;}
        let m=fs::symlink_metadata(&current).map_err(|_|"草稿目录或文件不可读")?;
        #[cfg(windows)] {use std::os::windows::fs::MetadataExt;if m.file_attributes()&0x400!=0{return Err("草稿路径存在重解析点".into());}}
        if m.file_type().is_symlink(){return Err("草稿路径存在符号链接".into());}
    }Ok(())
}
fn setup(root: &Path) -> Result<File, String> {
    safe(root.parent().ok_or("草稿目录无效")?)?;
    if !root.exists() {fs::create_dir(root).map_err(|_|"无法创建私有草稿目录")?;}
    safe(root)?;
    #[cfg(unix)] { use std::os::unix::fs::PermissionsExt; fs::set_permissions(root,fs::Permissions::from_mode(0o700)).map_err(|_|"草稿目录权限设置失败")?; }
    let lock_path=root.join("journal.lock");
    if lock_path.exists() {safe(&lock_path)?;}
    let lock=OpenOptions::new().read(true).write(true).create(true).truncate(false).open(lock_path).map_err(|_|"草稿日志锁不可用")?;
    lock.lock().map_err(|_|"草稿日志锁不可用")?;
    Ok(lock)
}
fn read(path: &Path) -> Result<Value, String> {
    safe(path)?;
    let mut f=File::open(path).map_err(|_|"草稿不可读")?;
    if !f.metadata().map_err(|_|"草稿元数据不可读")?.is_file() || f.metadata().map_err(|_|"草稿元数据不可读")?.len()>LIMIT {return Err("草稿大小或类型无效".into());}
    let mut b=Vec::new(); (&mut f).take(LIMIT+1).read_to_end(&mut b).map_err(|_|"草稿读取失败")?;
    if b.len() as u64>LIMIT {return Err("草稿超限".into());}
    let e:Value=serde_json::from_slice(&b).map_err(|_|"草稿截断或 JSON 损坏")?;
    if e["formatVersion"]!=1 {return Err("草稿封装版本未知".into());}
    let p=e["payload"].as_str().ok_or("草稿载荷无效")?;
    if e["length"].as_u64()!=Some(p.len() as u64) || e["sha256"]!=format!("{:x}",Sha256::digest(p.as_bytes())) {return Err("草稿完整性校验失败".into());}
    let v:Value=serde_json::from_str(p).map_err(|_|"草稿载荷损坏")?; validate(&v)?;
    if path.extension().is_some_and(|s|s=="draft") && path.file_name().and_then(|s|s.to_str())!=Some(filename(&v).as_str()) {return Err("草稿文件身份不匹配".into());}
    Ok(v)
}
fn filename(v: &Value) -> String {format!("{}-{:016}.draft",v["sessionId"].as_str().unwrap_or("invalid"),v["generation"].as_u64().unwrap_or(0))}
fn entries(root: &Path) -> Result<Vec<PathBuf>, String> {
    let mut paths=fs::read_dir(root).map_err(|_|"无法列出私有草稿日志")?.map(|e|e.map(|e|e.path()).map_err(|_|"草稿目录项不可读".to_string())).collect::<Result<Vec<_>,_>>()?;
    paths.sort(); Ok(paths)
}
fn quarantine(root: &Path, path: &Path) -> Result<(), String> {
    let q=root.join("quarantine");
    if !q.exists() {fs::create_dir(&q).map_err(|_|"无法创建诊断隔离目录")?;} safe(&q)?;
    // Never delete diagnostic evidence. At the budget, stop moving further files and report it.
    let items=entries(&q)?;
    if items.len()>=32 || items.iter().filter_map(|p|fs::symlink_metadata(p).ok()).map(|m|m.len()).sum::<u64>()>=64*1024*1024 {return Err("隔离诊断已达上限；保留原文件，需手动检查私有日志目录".into());}
    let name=path.file_name().ok_or("草稿文件名无效")?.to_string_lossy();
    for i in 0..33 {let dest=q.join(format!("{name}.{i}.quarantined")); if !dest.exists(){return fs::rename(path,dest).map_err(|_|"隔离失败，原日志已保留".into());}}
    Err("隔离名称用尽，原日志已保留".into())
}
fn list(root:&Path)->Result<Value,String>{
    let _lock=setup(root)?;
    let mut records=std::collections::BTreeMap::<String,Value>::new(); let mut diagnostics=vec![];
    for p in entries(root)? {
        if p.file_name().is_some_and(|s|s=="journal.lock" || s=="quarantine") {continue;}
        match if p.extension().is_some_and(|s|s=="draft") {read(&p)} else {Err("未发布暂存或无法识别的日志".into())} {
            Ok(v)=>{let key=v["sessionId"].as_str().unwrap().to_string();if records.get(&key).is_none_or(|old|old["generation"].as_u64()<v["generation"].as_u64()){records.insert(key,v);}},
            Err(reason)=>{let name=p.file_name().unwrap_or_default().to_string_lossy(); diagnostics.push(format!("{name}: {reason}")); if let Err(e)=quarantine(root,&p){diagnostics.push(e);}}
        }
    }
    let q=root.join("quarantine");if q.exists(){safe(&q)?;let count=entries(&q)?.len();if count>0{diagnostics.push(format!("已有 {count} 份隔离日志证据保留在 quarantine；不会自动删除或重放"));}}
    if records.len()>SESSIONS {diagnostics.push("草稿数量超过预算，全部保留；请恢复或清理已确认记录".into());}
    Ok(json!({"records":records.into_values().collect::<Vec<_>>(),"diagnostics":diagnostics}))
}
pub(crate) fn write(root:&Path,v:&Value,fault:&str)->Result<(),String>{
    validate(v)?; let _lock=setup(root)?;
    let session=v["sessionId"].as_str().unwrap(); let generation=v["generation"].as_u64().unwrap();
    let mut own=vec![];let mut sessions=std::collections::HashSet::new();let mut total=0;
    let mut paths=entries(root)?;paths.reverse();
    for p in paths {
      if p.extension().is_some_and(|s|s=="part") {quarantine(root,&p)?;continue;}
      if p.extension().is_some_and(|s|s=="draft") {
        total+=fs::metadata(&p).map_err(|_|"草稿预算无法核实")?.len();
        let old=read(&p).map_err(|_|"现有日志需先检查隔离，未覆盖原数据")?;
        let sid=old["sessionId"].as_str().unwrap();sessions.insert(sid.to_string());
        if sid==session {
            if old["noteId"]!=v["noteId"] || old["createdAt"]!=v["createdAt"] || old["projectId"]!=v["projectId"] {return Err("会话身份不可替换".into());}
            if old["generation"].as_u64().unwrap()>generation {return Err("旧检查点已过期".into());}
            if old["generation"].as_u64()==Some(generation) {return if old==*v {Ok(())}else{Err("相同代次不得替换内容".into())};}
            if !old["pending"].is_null() && !v["pending"].is_null() && old["pending"]["operationId"]==v["pending"]["operationId"] && old["pending"]!=v["pending"] {return Err("固定提交意图不可替换".into());}
            own.push(p);
        }
    }}
    if !sessions.contains(session) && sessions.len()>=SESSIONS {return Err("草稿保留已达 64 个会话，请先恢复或清理已确认记录".into());}
    let payload=serde_json::to_string(v).map_err(|_|"草稿编码失败")?;
    let bytes=serde_json::to_vec(&json!({"formatVersion":1,"length":payload.len(),"sha256":format!("{:x}",Sha256::digest(payload.as_bytes())),"payload":payload})).map_err(|_|"草稿封装失败")?;
    if bytes.len() as u64>LIMIT || total+bytes.len() as u64>TOTAL {return Err("草稿日志超过单项 32 MiB / 总量 256 MiB 预算；原记录已保留".into());}
    if fault=="before-write" {return Err("测试故障：检查点写入前".into());}
    let temp=root.join(format!("{session}-{generation:016}.part"));
    let mut options=OpenOptions::new(); options.write(true).create_new(true);
    #[cfg(unix)] {use std::os::unix::fs::OpenOptionsExt;options.mode(0o600);}
    let mut file=options.open(&temp).map_err(|_|"无法建立草稿暂存；原记录已保留")?;
    file.write_all(&bytes).and_then(|_|file.sync_all()).map_err(|_|"草稿暂存刷新失败；原记录已保留")?;drop(file);
    if read(&temp)?!=*v {return Err("草稿读回不一致".into());}
    if fault=="before-publish" {return Err("测试故障：检查点发布前".into());}
    // Same-volume hard link is atomic, refuses replacement, and keeps the last generation intact.
    let target=root.join(filename(v));fs::hard_link(&temp,&target).map_err(|_|"草稿原子发布失败；原记录已保留")?;
    OpenOptions::new().write(true).open(&target).and_then(|f|f.sync_all()).map_err(|_|"草稿发布后刷新失败；需核实原代次")?;
    if read(&target)?!=*v {return Err("草稿发布核实失败".into());}
    if fault=="after-publish" {return Err("测试故障：发布成功但确认丢失".into());}
    fs::remove_file(&temp).map_err(|_|"检查点已发布，暂存清理失败")?;
    own.sort();
    // Keep one predecessor. Cleanup failure does not erase the published generation.
    for old in own.iter().take(own.len().saturating_sub(1)) {fs::remove_file(old).map_err(|_|"检查点已发布，旧代次清理失败")?;}
    Ok(())
}
fn discard(root:&Path,session:&str,generation:u64,fault:&str)->Result<(),String>{
    crate::resource_files::valid_id(session)?;let _lock=setup(root)?;
    let mut own=vec![];
    for p in entries(root)? {if p.extension().is_some_and(|s|s=="draft") {let v=read(&p)?;if v["sessionId"]==session {own.push((p,v));}}}
    let Some((_,latest))=own.iter().max_by_key(|(_,v)|v["generation"].as_u64()) else{return Ok(());};
    if latest["generation"].as_u64()!=Some(generation) || !latest["pending"].is_null() {return Err("草稿已变化或仍有未确认提交，不允许清理".into());}
    if fault=="before-discard" {return Err("测试故障：草稿清理前".into());}
    // Oldest first: an interrupted cleanup cannot expose an earlier pending request as latest.
    own.sort_by_key(|(_,v)|v["generation"].as_u64());
    for (p,_) in own {fs::remove_file(p).map_err(|_|"草稿清理未完成，记录已保留")?;}Ok(())
}
fn root(app:&tauri::AppHandle,window:&tauri::WebviewWindow)->Result<PathBuf,String>{
    if window.label()!="main" {return Err("仅主窗口可访问草稿日志".into());}
    Ok(app.path().app_data_dir().map_err(|_|"无法定位私有草稿目录")?.join("drafts-v1"))
}
// Maintenance holds this same cross-process OS lock until its SQLite transaction commits.
// Read every generation conservatively; an unreadable/unknown/quarantined log blocks pruning.
pub(crate) fn history_guard(root:&Path)->Result<(File,Vec<Value>),String>{
    let lock=setup(root)?; let mut records=vec![];
    let paths=entries(root)?;
    if paths.len()>132 {return Err("日志数量超限，保护集合无法核实".into());}
    for p in paths {
        if p.file_name().is_some_and(|s|s=="journal.lock") {continue;}
        if p.file_name().is_some_and(|s|s=="quarantine") {safe(&p)?;if !entries(&p)?.is_empty(){return Err("存在隔离日志，保守暂停维护".into());}continue;}
        if !p.extension().is_some_and(|s|s=="draft") {return Err("存在未知或未发布日志，保守暂停维护".into());}
        records.push(read(&p)?);
    }
    Ok((lock,records))
}
pub(crate) fn validate_history_record(v:&Value)->Result<(),String>{validate(v)}
fn fault(app:&tauri::AppHandle)->String {
    if !app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t10.") && !app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t11."){return String::new();}
    std::env::var("MOSAICMIND_DRAFT_FAULT_FILE").ok().and_then(|p|fs::read_to_string(p).ok()).unwrap_or_default().trim().to_string()
}
#[tauri::command]
pub async fn list_draft_checkpoints(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<Value,String>{let root=root(&app,&window)?;tauri::async_runtime::spawn_blocking(move||list(&root)).await.map_err(|_|"草稿检查任务失败")?}
#[tauri::command]
pub async fn write_draft_checkpoint(app:tauri::AppHandle,window:tauri::WebviewWindow,record:Value)->Result<(),String>{let root=root(&app,&window)?;let fault=fault(&app);tauri::async_runtime::spawn_blocking(move||write(&root,&record,&fault)).await.map_err(|_|"草稿检查点任务失败")?}
#[tauri::command]
pub async fn discard_draft_checkpoint(app:tauri::AppHandle,window:tauri::WebviewWindow,session_id:String,generation:u64)->Result<(),String>{let root=root(&app,&window)?;let fault=fault(&app);tauri::async_runtime::spawn_blocking(move||discard(&root,&session_id,generation,&fault)).await.map_err(|_|"草稿清理任务失败")?}
#[tauri::command]
pub fn acknowledge_draft_commit(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<(),String>{
    root(&app,&window)?;
    if fault(&app)=="after-body-commit" {Err("测试故障：正文提交成功但协调器响应丢失".into())} else {Ok(())}
}
#[tauri::command]
pub fn draft_recovery_environment(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<Value,String>{
    let directory=root(&app,&window)?;
    Ok(json!({"appId":app.config().identifier,"pid":std::process::id(),"journalDirectory":directory,"database":directory.parent().unwrap().join("mosaicmind.db"),"resourceDirectory":directory.parent().unwrap().join("assets")}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize,Ordering};
    static SEQ:AtomicUsize=AtomicUsize::new(0);
    fn fixture()->(PathBuf,Value){
        let root=std::env::temp_dir().join(format!("mosaicmind-draft-{}-{}",std::process::id(),SEQ.fetch_add(1,Ordering::Relaxed)));
        let v=json!({"schemaVersion":1,"sessionId":"11111111-1111-4111-8111-111111111111","noteId":"22222222-2222-4222-8222-222222222222","generation":1,
            "createdAt":"2026-10-17T00:00:00Z","projectId":null,"baseRevision":1,"localVersion":1,"committedVersion":0,
            "draft":{"title":"草稿 🧩","content":{"format":"markdown","schemaVersion":1,"source":"\u{feff}# 中文 e\u{301} 🧩  \r\n末尾\r\n","textFormat":{"encoding":"utf-8","bom":true,"eol":"crlf"}}},
            "pending":null,"updatedAt":1234,"ignored":false,"supersedes":null});(root,v)
    }
    fn clean(p:PathBuf){fs::remove_dir_all(p).unwrap();}
    #[test]fn exact_published_bytes_and_metadata_survive_fresh_reader(){let(root,v)=fixture();write(&root,&v,"").unwrap();assert_eq!(read(&root.join(filename(&v))).unwrap(),v);let result=list(&root).unwrap();assert_eq!(result["records"][0],v);assert_eq!(entries(&root).unwrap().len(),2);clean(root);}
    #[test]fn immutable_generation_and_late_checkpoint_cannot_replace_latest(){let(root,mut v)=fixture();write(&root,&v,"").unwrap();let old=v.clone();v["generation"]=json!(3);v["draft"]["content"]["source"]=json!("newest");write(&root,&v,"").unwrap();assert!(write(&root,&old,"").is_err());let mut replaced=v.clone();replaced["draft"]["title"]=json!("changed");assert!(write(&root,&replaced,"").is_err());write(&root,&v,"").unwrap();assert_eq!(list(&root).unwrap()["records"][0],v);clean(root);}
    #[test]fn multiple_documents_and_two_generation_retention(){let(root,mut v)=fixture();for generation in 1..6{v["generation"]=json!(generation);write(&root,&v,"").unwrap();}let mut other=v.clone();other["sessionId"]=json!("33333333-3333-4333-8333-333333333333");other["noteId"]=json!("44444444-4444-4444-8444-444444444444");write(&root,&other,"").unwrap();assert_eq!(list(&root).unwrap()["records"].as_array().unwrap().len(),2);assert_eq!(entries(&root).unwrap().iter().filter(|p|p.extension().is_some_and(|e|e=="draft")).count(),3);clean(root);}
    #[test]fn prewrite_failure_keeps_previous_checkpoint(){let(root,mut v)=fixture();write(&root,&v,"").unwrap();let old=v.clone();v["generation"]=json!(2);assert!(write(&root,&v,"before-write").is_err());assert_eq!(list(&root).unwrap()["records"][0],old);clean(root);}
    #[test]fn before_publication_failure_quarantines_staging_and_uses_previous(){let(root,mut v)=fixture();write(&root,&v,"").unwrap();let old=v.clone();v["generation"]=json!(2);assert!(write(&root,&v,"before-publish").is_err());let result=list(&root).unwrap();assert_eq!(result["records"][0],old);assert!(!result["diagnostics"].as_array().unwrap().is_empty());assert_eq!(entries(&root.join("quarantine")).unwrap().len(),1);clean(root);}
    #[test]fn published_but_acknowledgement_lost_is_idempotent(){let(root,v)=fixture();assert!(write(&root,&v,"after-publish").is_err());write(&root,&v,"").unwrap();assert_eq!(list(&root).unwrap()["records"][0],v);clean(root);}
    #[test]fn corruption_truncation_unknown_version_and_duplicate_identity_are_preserved(){let(root,v)=fixture();write(&root,&v,"").unwrap();fs::write(root.join("truncated.draft"),b"{\"formatVersion\":").unwrap();fs::write(root.join("unknown.draft"),b"{\"formatVersion\":9}").unwrap();fs::copy(root.join(filename(&v)),root.join("duplicate.draft")).unwrap();let result=list(&root).unwrap();assert_eq!(result["records"].as_array().unwrap().len(),1);assert_eq!(entries(&root.join("quarantine")).unwrap().len(),3);assert!(list(&root).unwrap()["diagnostics"].as_array().unwrap().len()>0);clean(root);}
    #[test]fn checksum_and_size_are_checked_before_restore(){let(root,v)=fixture();write(&root,&v,"").unwrap();let p=root.join(filename(&v));let mut envelope:Value=serde_json::from_slice(&fs::read(&p).unwrap()).unwrap();envelope["sha256"]=json!("invalid");fs::write(&p,serde_json::to_vec(&envelope).unwrap()).unwrap();assert!(read(&p).is_err());let huge=root.join("huge.draft");File::create(&huge).unwrap().set_len(LIMIT+1).unwrap();assert!(read(&huge).is_err());clean(root);}
    #[test]fn unrecognized_payload_is_quarantined_even_with_valid_checksum(){let(root,v)=fixture();write(&root,&v,"").unwrap();let p=root.join(filename(&v));let mut bad=v.clone();bad["futureField"]=json!(true);let payload=serde_json::to_string(&bad).unwrap();fs::write(&p,serde_json::to_vec(&json!({"formatVersion":1,"length":payload.len(),"sha256":format!("{:x}",Sha256::digest(payload.as_bytes())),"payload":payload})).unwrap()).unwrap();assert_eq!(list(&root).unwrap()["records"],json!([]));assert_eq!(entries(&root.join("quarantine")).unwrap().len(),1);clean(root);}
    #[test]fn pending_intent_is_complete_immutable_and_cannot_be_discarded(){let(root,mut v)=fixture();v["pending"]=json!({"id":v["noteId"],"draft":v["draft"],"revision":1,"version":1,"operationId":"55555555-5555-4555-8555-555555555555"});write(&root,&v,"").unwrap();assert!(discard(&root,v["sessionId"].as_str().unwrap(),1,"").is_err());let mut changed=v.clone();changed["generation"]=json!(2);changed["pending"]["revision"]=json!(2);changed["baseRevision"]=json!(2);assert!(write(&root,&changed,"").is_err());assert_eq!(list(&root).unwrap()["records"][0],v);clean(root);}
    #[test]fn confirmation_keeps_new_visible_draft_and_cleanup_has_generation_guard(){let(root,mut v)=fixture();v["localVersion"]=json!(2);v["pending"]=json!({"id":v["noteId"],"draft":v["draft"],"revision":1,"version":1,"operationId":"55555555-5555-4555-8555-555555555555"});v["draft"]["content"]["source"]=json!("new visible");write(&root,&v,"").unwrap();v["generation"]=json!(2);v["baseRevision"]=json!(2);v["committedVersion"]=json!(1);v["pending"]=Value::Null;write(&root,&v,"").unwrap();assert_eq!(list(&root).unwrap()["records"][0]["draft"]["content"]["source"],"new visible");let session=v["sessionId"].as_str().unwrap();assert!(discard(&root,session,1,"").is_err());assert!(discard(&root,session,2,"before-discard").is_err());assert_eq!(list(&root).unwrap()["records"][0],v);discard(&root,session,2,"").unwrap();discard(&root,session,2,"").unwrap();assert_eq!(list(&root).unwrap()["records"],json!([]));clean(root);}
    #[test]fn invalid_identity_version_and_format_are_rejected(){let(root,v)=fixture();for key in ["sessionId","noteId"]{let mut bad=v.clone();bad[key]=json!("../../secret");assert!(write(&root,&bad,"").is_err());}for key in ["schemaVersion","generation"]{let mut bad=v.clone();bad[key]=json!(0);assert!(write(&root,&bad,"").is_err());}let mut bad=v.clone();bad["draft"]["content"]["textFormat"]["bom"]=json!("true");assert!(write(&root,&bad,"").is_err());assert!(!root.exists());}
    #[test]fn finite_session_budget_never_evicts_existing_unconfirmed_drafts(){let(root,mut v)=fixture();for n in 0..SESSIONS{v["sessionId"]=json!(format!("{n:08x}-1111-4111-8111-111111111111"));write(&root,&v,"").unwrap();}v["sessionId"]=json!("ffffffff-1111-4111-8111-111111111111");assert!(write(&root,&v,"").is_err());assert_eq!(list(&root).unwrap()["records"].as_array().unwrap().len(),SESSIONS);clean(root);}
    #[cfg(windows)]#[test]fn private_directory_junction_is_refused(){let(root,v)=fixture();let actual=root.with_extension("actual");fs::create_dir(&actual).unwrap();assert!(std::process::Command::new("cmd").args(["/c","mklink","/J"]).arg(&root).arg(&actual).output().unwrap().status.success());assert!(write(&root,&v,"").is_err());fs::remove_dir(root).unwrap();fs::remove_dir(actual).unwrap();}
}
