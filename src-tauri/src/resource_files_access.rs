use super::*;

type Binding = (String, String, String, i64);

pub(crate) async fn resolve(app: &tauri::AppHandle, note_id: &str, id: &str) -> Result<Binding, String> {
    resolve_binding(app, note_id, id, false).await
}

async fn resolve_binding(app: &tauri::AppHandle, note_id: &str, id: &str, image_only: bool) -> Result<Binding, String> {
    valid_id(id)?; valid_id(note_id)?;
    let instances = app.state::<tauri_plugin_sql::DbInstances>();
    let dbs = instances.0.read().await;
    let Some(tauri_plugin_sql::DbPool::Sqlite(pool)) = dbs.get("sqlite:mosaicmind.db") else {
        return Err("数据库：资源连接不可用".into());
    };
    resolve_binding_in(pool, note_id, id, image_only).await
}

#[cfg(test)]
pub(crate) async fn resolve_in(pool: &sqlx::SqlitePool, note_id: &str, id: &str) -> Result<Binding, String> {
    resolve_binding_in(pool, note_id, id, false).await
}

pub(super) async fn resolve_binding_in(pool: &sqlx::SqlitePool, note_id: &str, id: &str, image_only: bool) -> Result<Binding, String> {
    valid_id(id)?; valid_id(note_id)?;
    let row: Option<Binding> = sqlx::query_as("SELECT a.source,b.name,b.sha256,b.size \
        FROM (SELECT * FROM document_resource_bindings UNION ALL SELECT * FROM whiteboard_resource_bindings) b \
        JOIN asset_records a ON a.id=b.asset_id WHERE b.id=? AND b.note_id=? AND (NOT ? OR b.kind='image')")
        .bind(id).bind(note_id).bind(image_only).fetch_optional(pool).await
        .map_err(|_| "数据库：无法核实文档资源授权")?;
    row.ok_or(if image_only { "图片缺失、类型不符或未获此文档关联授权" } else { "资源缺失或未获此文档关联授权" }.into())
}

pub(crate) async fn resource_bytes(app: &tauri::AppHandle, note_id: &str, id: &str) -> Result<(Vec<u8>, Value), String> {
    let binding = resolve(app, note_id, id).await?;
    read_bound_resource(app, id, binding)
}

fn read_bound_resource(app: &tauri::AppHandle, id: &str, (source, name, hash, size): Binding) -> Result<(Vec<u8>, Value), String> {
    read_bound_resource_with_limit(app,id,(source,name,hash,size),FILE_LIMIT)
}
fn read_bound_resource_with_limit(app:&tauri::AppHandle,id:&str,(source,name,hash,size):Binding,limit:u64)->Result<(Vec<u8>,Value),String>{
    let storage_id=source.strip_prefix("mosaicmind-asset://").ok_or("资源存储身份无效")?; valid_id(storage_id)?;
    let path=crate::asset_files::path(app,storage_id)?.with_extension("bin");
    let bytes=read_bounded(&path,limit).map_err(|error|format!("资源 {id} 缺失或不可读：{error}"))?;
    let info=inspect(&bytes,&name)?;
    if info["sha256"].as_str()!=Some(hash.as_str()) || bytes.len() as i64 != size {return Err("资源校验失败：受管文件内容或长度已变化".into());}
    Ok((bytes,info))
}
#[tauri::command]
pub async fn read_document_geojson(app:tauri::AppHandle, window:tauri::WebviewWindow, note_id:String, id:String)->Result<tauri::ipc::Response,String>{
    main_window(&window)?;
    let binding=resolve(&app,&note_id,&id).await?;
    if binding.3<=0 || binding.3 as u64>maps::MAP_LIMIT ||
       !Path::new(&binding.1).extension().and_then(|ext|ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("geojson") || ext.eq_ignore_ascii_case("json")) {
        return Err("关联不是受支持的 GeoJSON 附件。".into());
    }
    let (bytes,_)=read_bound_resource_with_limit(&app,&id,binding,maps::MAP_LIMIT)?;
    maps::validate_envelope(&bytes)?;
    Ok(tauri::ipc::Response::new(bytes))
}
#[tauri::command]
pub async fn read_document_resource(app:tauri::AppHandle,window:tauri::WebviewWindow,note_id:String,id:String)->Result<Value,String> {
    main_window(&window)?;
    // Reject non-images at the binding before opening any asset. A forged poster can never preload an attachment.
    let binding = resolve_binding(&app, &note_id, &id, true).await?;
    let (bytes, info) = read_bound_resource(&app, &id, binding)?;
    // The stored kind does not replace inspection and digest verification.
    if info["kind"]!="image" {return Err("附件不允许通过图片预览接口读取".into());}
    Ok(json!({"bytes":bytes,"mime":info["mime"],"name":info["name"]}))
}
/// The renderer calls this only on explicit load. The claimed MIME is not trusted.
#[tauri::command]
pub async fn read_document_media(app:tauri::AppHandle,window:tauri::WebviewWindow,note_id:String,id:String,mime:String)->Result<tauri::ipc::Response,String>{
    main_window(&window)?;
    if !matches!(mime.as_str(),"audio/mpeg"|"audio/wav"|"video/mp4") {return Err("不支持的正文媒体格式".into());}
    static READS: std::sync::LazyLock<tokio::sync::Semaphore> = std::sync::LazyLock::new(|| tokio::sync::Semaphore::new(2));
    let _permit=READS.try_acquire().map_err(|_|"媒体读取繁忙，请稍后重试")?;
    let (bytes,info)=resource_bytes(&app,&note_id,&id).await?;
    if info["kind"]!="attachment" || info["mime"].as_str()!=Some(mime.as_str()) {return Err("媒体类型与正文引用不匹配".into());}
    Ok(tauri::ipc::Response::new(bytes))
}
#[tauri::command]
pub async fn verify_document_resource(app:tauri::AppHandle,window:tauri::WebviewWindow,note_id:String,id:String)->Result<(),String>{
    main_window(&window)?;resource_bytes(&app,&note_id,&id).await?;Ok(())
}

#[cfg(windows)]
pub(super) fn save_copy(bytes:&[u8],name:&str)->Result<bool,String> {
    use windows::{core::{PCWSTR,PWSTR},Win32::UI::Controls::Dialogs::{GetSaveFileNameW,CommDlgExtendedError,OPENFILENAMEW,OFN_EXPLORER,OFN_NOCHANGEDIR,OFN_PATHMUSTEXIST}};
    safe_name(name)?;
    let mut buffer=vec![0u16;32768]; let initial:Vec<u16>=name.encode_utf16().collect(); buffer[..initial.len()].copy_from_slice(&initial);
    let title:Vec<u16>="另存附件副本（须使用新文件名，不自动打开或执行）\0".encode_utf16().collect();
    let mut dialog=OPENFILENAMEW{lStructSize:std::mem::size_of::<OPENFILENAMEW>() as u32,lpstrFile:PWSTR(buffer.as_mut_ptr()),nMaxFile:buffer.len() as u32,lpstrTitle:PCWSTR(title.as_ptr()),Flags:OFN_EXPLORER|OFN_NOCHANGEDIR|OFN_PATHMUSTEXIST,..Default::default()};
    if !unsafe{GetSaveFileNameW(&mut dialog)}.as_bool(){return if unsafe{CommDlgExtendedError()}.0==0 {Ok(false)}else{Err("另存：系统对话框失败".into())};}
    use std::os::windows::ffi::OsStringExt;
    let length=buffer.iter().position(|c|*c==0).ok_or("另存路径无效")?;
    let destination=PathBuf::from(std::ffi::OsString::from_wide(&buffer[..length]));
    write_copy(bytes,&destination)
}
#[cfg(windows)]
pub(super) fn write_copy(bytes:&[u8],destination:&Path)->Result<bool,String>{
    safe_name(&destination.file_name().ok_or("另存名称无效")?.to_string_lossy())?;
    let parent=destination.parent().ok_or("另存目录无效")?;
    // Validate a directory through each component without requiring it to be a file.
    let mut current=PathBuf::new();
    for component in parent.components(){current.push(component);if current.exists(){
        use std::os::windows::fs::MetadataExt;
        let meta=fs::symlink_metadata(&current).map_err(|_|"另存目录不可用")?;
        if meta.file_attributes()&0x400!=0 || meta.file_type().is_symlink(){return Err("另存：拒绝重解析目录".into());}
    }}
    let parent_actual=fs::canonicalize(parent).map_err(|_|"另存目录不可用")?;
    let target=parent_actual.join(destination.file_name().ok_or("另存名称无效")?);
    let mut file=OpenOptions::new().create_new(true).write(true).open(&target).map_err(|_|"另存：文件已存在或无权创建，请使用新文件名")?;
    if crate::document_files::handle_path(&file)?!=target{return Err("另存：目标实际路径变化，未写入内容".into());}
    let result=file.write_all(bytes).and_then(|_|file.sync_all());drop(file);
    if result.is_err(){let _=fs::remove_file(target);return Err("另存副本失败，已清理本次未完成副本".into());}
    Ok(true)
}
#[tauri::command]
pub async fn save_document_attachment(app:tauri::AppHandle,window:tauri::WebviewWindow,note_id:String,id:String)->Result<bool,String>{
    main_window(&window)?;let(bytes,info)=resource_bytes(&app,&note_id,&id).await?;
    let name=info["name"].as_str().ok_or("资源名称无效")?.to_owned();
    tauri::async_runtime::spawn_blocking(move||{
        #[cfg(windows)]{
            // OS save-result injection is available only in an independently identified test build.
            if app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t8.")||(app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t9.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t10.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t11.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t12.")))) {
                if let Ok(manifest)=std::env::var("MOSAICMIND_RESOURCE_SAVE_FIXTURE") {
                    let data=read_bounded(Path::new(&manifest),65536)?;
                    let destination:Option<String>=serde_json::from_slice(&data).map_err(|_|"另存测试清单错误")?;
                    return match destination {Some(path)=>write_copy(&bytes,Path::new(&path)),None=>Ok(false)};
                }
            }
            save_copy(&bytes,&name)
        }
        #[cfg(not(windows))]{let _=(bytes,name);Err("此版本另存暂支持 Windows".into())}
    }).await.map_err(|_|"另存任务失败")?
}

// Delete only this session's unpublished file after a DB query proves it was never associated.
