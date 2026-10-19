use std::{fs::{self, OpenOptions}, io::Write, path::PathBuf};
use tauri::Manager;

pub(crate) fn path(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    if id.len() != 36 || !id.bytes().enumerate().all(|(i,b)| if [8,13,18,23].contains(&i) { b == b'-' } else { b.is_ascii_hexdigit() }) { return Err("素材 ID 无效".into()); }
    let root = app.path().app_data_dir().map_err(|_| "资源目录不可用")?.join("assets");
    let mut current = PathBuf::new();
    for component in root.components() {
        current.push(component);
        if current.exists() {
            let metadata = fs::symlink_metadata(&current).map_err(|_| "资源目录不可检查")?;
            #[cfg(windows)] { use std::os::windows::fs::MetadataExt; if metadata.file_attributes() & 0x400 != 0 { return Err("资源目录不能为重解析点".into()); } }
            if metadata.file_type().is_symlink() { return Err("资源目录不能为符号链接".into()); }
        }
    }
    fs::create_dir_all(&root).map_err(|_| "资源目录无法创建")?; Ok(root.join(format!("{}.part", id)))
}
#[tauri::command]
pub async fn read_stored_asset(app: tauri::AppHandle, window: tauri::WebviewWindow, id: String) -> Result<Vec<u8>, String> {
    if window.label() != "main" { return Err("仅主窗口可读取素材".into()); }
    // Document resources require the note+logical-id resolver, including through the legacy API.
    let instances = app.state::<tauri_plugin_sql::DbInstances>(); let dbs = instances.0.read().await;
    let Some(tauri_plugin_sql::DbPool::Sqlite(pool)) = dbs.get("sqlite:mosaicmind.db") else { return Err("素材数据库不可用".into()); };
    let source=format!("mosaicmind-asset://{id}");
    // Legacy material analysis keeps its original material-library authorization. A new T8
    // material is identified by its creating receipt, including later deduplicated references.
    // Merely associating a pre-existing material must not disable its existing analysis action.
    let (legacy,):(i64,) = sqlx::query_as("SELECT count(*) FROM asset_records a WHERE a.source=? AND a.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM document_resource_operations origin WHERE origin.id=a.id) AND NOT EXISTS(SELECT 1 FROM document_backup_resources b WHERE b.asset_id=a.id AND b.owned_asset=1)").bind(&source).fetch_one(pool).await.map_err(|_| "无法核实素材身份")?;
    if legacy == 0 { return Err("文档资源必须通过文档关联读取；未登记素材不能直接读取".into()); }
    let source = path(&app, &id)?.with_extension("bin");
    crate::resource_files::read_bounded(&source,32*1024*1024)
}
#[tauri::command]
pub fn begin_asset_write(app: tauri::AppHandle, window: tauri::WebviewWindow, id: String) -> Result<(), String> { if window.label()!="main" {return Err("仅主窗口可写入素材".into());} let part=path(&app,&id)?; if part.with_extension("bin").exists() { return Err("素材已完成，不能覆盖".into()); } let file = OpenOptions::new().create_new(true).write(true).open(&part).map_err(|_| "素材暂存创建失败")?; verify_handle(&file,&part)?; Ok(()) }
fn verify_handle(file:&std::fs::File,part:&std::path::Path)->Result<(),String>{
    let actual=crate::document_files::validate_file_path(part)?;
    #[cfg(windows)] if crate::document_files::handle_path(file)?!=actual {return Err("素材实际路径变化".into());}
    #[cfg(not(windows))] let _=(file,actual);
    Ok(())
}
fn writer(part:&std::path::Path,append:bool)->Result<std::fs::File,String>{
    crate::document_files::validate_file_path(part)?;
    let mut options=OpenOptions::new();options.write(true).append(append);
    #[cfg(windows)] {use std::os::windows::fs::OpenOptionsExt;options.share_mode(1);}
    let file=options.open(part).map_err(|_|"素材暂存不可写")?;verify_handle(&file,part)?;Ok(file)
}
#[tauri::command]
pub fn append_asset_chunk(app: tauri::AppHandle, window: tauri::WebviewWindow, id: String, chunk: Vec<u8>) -> Result<(), String> { if window.label()!="main" {return Err("仅主窗口可写入素材".into());} if chunk.len()>1024*1024 {return Err("素材分块超限".into());} let part=path(&app,&id)?; let mut file = writer(&part,true)?; if file.metadata().map_err(|_| "素材大小不可检查")?.len()+chunk.len() as u64>crate::resource_files::write_budget(&app,&id)? {return Err("素材分块超过原生大小预留（旧素材最多 32 MiB）".into());} file.write_all(&chunk).map_err(|_| "素材分块写入失败".into()) }
#[tauri::command]
pub fn finish_asset_write(app: tauri::AppHandle, window: tauri::WebviewWindow, id: String) -> Result<(), String> { if window.label()!="main" {return Err("仅主窗口可写入素材".into());} let part = path(&app, &id)?; let final_path = part.with_extension("bin"); let file=writer(&part,false)?; file.sync_all().map_err(|_| "素材落盘失败")?; drop(file); fs::hard_link(&part, final_path).map_err(|_| "素材完成失败，未覆盖已有资源")?; fs::remove_file(part).map_err(|_| "素材暂存清理失败".into()) }
#[tauri::command]
pub fn discard_asset_write(app: tauri::AppHandle, id: String) -> Result<(), String> { let _ = fs::remove_file(path(&app, &id)?); Ok(()) }
#[tauri::command]
pub fn open_stored_asset(id: String) -> Result<(), String> { let _=id; Err("素材不能作为应用页面执行。请使用文档预览中的另存附件副本。".into()) }
