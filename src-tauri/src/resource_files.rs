// Explicit picker/drop grants and managed copies. No caller-supplied source/destination paths.
use std::{collections::{HashMap, HashSet}, fs::{self, File, OpenOptions}, io::{Cursor, Read, Write}, path::{Path, PathBuf}, sync::Mutex};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::{Emitter, Manager};
use crate::document_files::{validate_file_path, open_selected};

#[path = "resource_media.rs"]
mod media;

pub const FILE_LIMIT: u64 = 8 * 1024 * 1024;
const BATCH_LIMIT: u64 = 32 * 1024 * 1024;
const COUNT_LIMIT: usize = 16;
#[derive(Default)]
pub struct ResourceSelections(Mutex<HashMap<String, PathBuf>>, Mutex<HashMap<String,u64>>, Mutex<()>);
pub(crate) fn write_budget(app:&tauri::AppHandle,id:&str)->Result<u64,String>{
    Ok(app.state::<ResourceSelections>().1.lock().map_err(|_|"资源大小预留不可用")?.get(id).copied().unwrap_or(BATCH_LIMIT))
}
fn exact_size(actual:u64,expected:u64)->Result<(),String>{
    if actual==expected{Ok(())}else{Err("读取/存储：字节数与本项大小预留不符，文件可能已变化；未完成资源".into())}
}

pub(crate) fn valid_id(id: &str) -> Result<(), String> {
    if id.len() == 36 && id.bytes().enumerate().all(|(i,b)| if [8,13,18,23].contains(&i) { b == b'-' } else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) }) { Ok(()) }
    else { Err("资源逻辑身份无效".into()) }
}
fn main_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() == "main" { Ok(()) } else { Err("仅工作区主窗口可访问资源".into()) }
}
fn claim(app:&tauri::AppHandle,state:&ResourceSelections,id:&str,size:u64)->Result<(),String>{
    valid_id(id)?;let mut owned=state.1.lock().map_err(|_|"资源任务状态不可用")?;
    if size==0||size>FILE_LIMIT||(!owned.contains_key(id)&&owned.len()>=COUNT_LIMIT)||owned.iter().filter(|(key,_)|key.as_str()!=id).map(|(_,size)|size).sum::<u64>()+size>BATCH_LIMIT{return Err("策略拒绝：本批单项 8 MiB / 16 项 / 32 MiB 超限".into());}
    if !owned.contains_key(id){
        let part=crate::asset_files::path(app,id)?;if part.exists()||part.with_extension("bin").exists(){return Err("存储身份已占用，不能接管旧文件".into());}owned.insert(id.to_owned(),size);
    }else{owned.insert(id.to_owned(),size);}Ok(())
}
#[tauri::command]
pub fn begin_document_resource(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,size:u64,state:tauri::State<'_,ResourceSelections>)->Result<bool,String>{
    main_window(&window)?;if size==0||size>FILE_LIMIT{return Err("策略拒绝：空文件或超过 8 MiB".into());}claim(&app,&state,&id,size)?;
    let _guard=state.2.lock().map_err(|_|"资源写入锁不可用")?;
    let part=crate::asset_files::path(&app,&id)?;if part.with_extension("bin").exists(){return Ok(true);}
    if part.exists(){fs::remove_file(&part).map_err(|_|"存储：暂存清理失败")?;}
    OpenOptions::new().create_new(true).write(true).open(part).map_err(|_|"存储：暂存创建失败")?;Ok(false)
}
fn safe_name(name: &str) -> Result<&str, String> {
    if name.is_empty() || name.len() > 1024 || name.chars().any(|c| c.is_control() || "/\\:".contains(c)) || name == "." || name == ".." {
        Err("策略拒绝：文件显示名称无效".into())
    } else { Ok(name) }
}
pub(crate) fn read_bounded(path: &Path, limit: u64) -> Result<Vec<u8>, String> {
    let actual = validate_file_path(path)?;
    let mut file = open_selected(&actual)?;
    #[cfg(windows)] if crate::document_files::handle_path(&file)? != actual { return Err("读取：实际路径与授权不一致".into()); }
    let before = file.metadata().map_err(|_| "读取：无法检查大小")?;
    if !before.is_file() || before.len() > limit { return Err(format!("策略拒绝：文件大小超过 {} MiB 限制",limit/1024/1024)); }
    let mut bytes = Vec::with_capacity(before.len() as usize);
    (&mut file).take(limit + 1).read_to_end(&mut bytes).map_err(|_| "读取：读取失败")?;
    let after = file.metadata().map_err(|_| "读取：无法复核文件")?;
    if bytes.len() as u64 != before.len() || before.len() != after.len() || before.modified().ok() != after.modified().ok() || validate_file_path(path)? != actual {
        return Err("读取：文件在读取期间变化，请重试".into());
    }
    Ok(bytes)
}

// Check signatures and dimensions before decoding or allocating pixels. Only raster PNG/JPEG.
pub(crate) fn inspect(bytes: &[u8], name: &str) -> Result<Value, String> {
    safe_name(name)?;
    if bytes.is_empty() || bytes.len() as u64 > FILE_LIMIT { return Err("策略拒绝：空文件或单文件超过 8 MiB".into()); }
    let extension = Path::new(name).extension().unwrap_or_default().to_string_lossy().to_ascii_lowercase();
    let (mime, kind, dimensions) = match extension.as_str() {
        "png" | "jpg" | "jpeg" => {
            let format = image::guess_format(bytes).map_err(|_| "类型：图片内容无法识别或已损坏")?;
            if !matches!((extension.as_str(),format), ("png",image::ImageFormat::Png) | ("jpg" | "jpeg",image::ImageFormat::Jpeg)) { return Err("类型：扩展名与图片真实类型不符（仅 PNG/JPEG）".into()); }
            if format == image::ImageFormat::Png {
                let mut offset=8usize;
                while let Some(header)=bytes.get(offset..offset.saturating_add(8)) {
                    let length=u32::from_be_bytes(header[..4].try_into().map_err(|_|"图片头部损坏")?) as usize;
                    if matches!(&header[4..8], b"acTL"|b"fcTL"|b"fdAT") {return Err("策略拒绝：暂不支持动画 PNG，请选择静态 PNG/JPEG".into());}
                    offset=offset.checked_add(length).and_then(|n|n.checked_add(12)).filter(|n|*n<=bytes.len()).ok_or("图片：PNG 分块损坏")?;
                    if &header[4..8]==b"IEND" {break;}
                }
            }
            let (width,height) = image::ImageReader::with_format(Cursor::new(bytes), format).into_dimensions().map_err(|_| "图片：头部损坏或尺寸不可读取")?;
            if width == 0 || height == 0 || width > 8192 || height > 8192 || u64::from(width)*u64::from(height) > 16_000_000 { return Err("策略拒绝：图片最长边 8192，最多 1600 万像素".into()); }
            let mut reader = image::ImageReader::with_format(Cursor::new(bytes), format);
            let mut limits = image::Limits::default(); limits.max_image_width=Some(8192); limits.max_image_height=Some(8192); limits.max_alloc=Some(64*1024*1024); reader.limits(limits);
            reader.decode().map_err(|_| "图片：完整解码失败，未导入")?;
            (if format == image::ImageFormat::Png { "image/png" } else { "image/jpeg" }, "image", json!({"width":width,"height":height}))
        },
        "txt" | "md" | "csv" | "json" | "geojson" => {
            let text = std::str::from_utf8(bytes).map_err(|_| "类型：文本附件须为 UTF-8")?;
            let leading = text.trim_start_matches('\u{feff}').trim_start().to_ascii_lowercase();
            if leading.starts_with('<') || text.contains('\0') || bytes.starts_with(b"MZ") || bytes.starts_with(b"\x7fELF") { return Err("策略拒绝：主动内容或伪装文本附件".into()); }
            ("text/plain", if extension == "md" { "markdown" } else { "text" }, Value::Null)
        },
        "mp3" | "wav" | "mp4" => (media::inspect_media(bytes, &extension).ok_or("类型：音视频文件头损坏或与扩展名不符")?, "attachment", Value::Null),
        "pdf" if bytes.starts_with(b"%PDF-") => ("application/pdf", "pdf", Value::Null),
        "zip" | "docx" | "xlsx" | "pptx" if bytes.starts_with(b"PK\x03\x04") || bytes.starts_with(b"PK\x05\x06") => ("application/zip", "attachment", Value::Null),
        _ => return Err("策略拒绝：仅接受 PNG/JPEG、UTF-8 txt/md/csv/json、PDF、ZIP/docx/xlsx/pptx、MP3/WAV/MP4；SVG/HTML/可执行文件不导入".into()),
    };
    Ok(json!({ "name":name, "mime":mime, "kind":kind, "size":bytes.len(), "sha256":format!("{:x}", Sha256::digest(bytes)), "dimensions":dimensions }))
}

fn authorize(paths: Vec<PathBuf>, grants: &mut HashMap<String, PathBuf>) -> Result<Vec<Value>, String> {
    if paths.len() > COUNT_LIMIT { return Err("策略拒绝：每批最多 16 项 / 32 MiB".into()); }
    let batch = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|_| "时钟错误")?.as_nanos();
    let mut seen = HashSet::new(); let mut total=0; let mut result=vec![];
    if grants.len()+paths.len()>256{return Err("选择授权过多，请关闭资源结果后重试".into());}
    for (index,path) in paths.into_iter().enumerate() {
        let name=path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let token=format!("resource-{batch:x}-{index}");
        let checked=validate_file_path(&path).and_then(|actual| {
            if !seen.insert(actual.clone()) { return Ok(None); }
            let size=fs::metadata(&actual).map_err(|_| "读取：无法检查文件大小")?.len();
            if size == 0 || size > FILE_LIMIT || total+size > BATCH_LIMIT { return Err("策略拒绝：空文件、单文件 8 MiB 或本批 32 MiB 超限".into()); }
            total+=size; grants.insert(token.clone(),actual); Ok(Some(size))
        });
        match checked {
            Ok(Some(size)) => result.push(json!({"token":token,"name":name,"size":size})),
            Ok(None) => (),
            Err(error) => result.push(json!({"token":token,"name":name,"size":0,"error":error})),
        }
    }
    Ok(result)
}

#[tauri::command]
pub async fn select_document_resources(app: tauri::AppHandle, window: tauri::WebviewWindow, state: tauri::State<'_,ResourceSelections>) -> Result<Vec<Value>,String> {
    main_window(&window)?;
    let isolated=app.config().identifier.starts_with("com.mosaicmind.releasesmoke.whiteboard.")||app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t8.")||(app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t9.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t10.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t11.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t12."))));
    let paths=tauri::async_runtime::spawn_blocking(move || {
        if isolated {
            if let Ok(manifest)=std::env::var("MOSAICMIND_RESOURCE_PICK_FIXTURE") {
                let file=File::open(manifest).map_err(|_| "测试清单不可读")?;
                if file.metadata().map_err(|_| "测试清单错误")?.len()>65536 { return Err("测试清单过大".into()); }
                let paths:Vec<String>=serde_json::from_reader(file).map_err(|_| "测试清单错误")?;
                return Ok(paths.into_iter().map(PathBuf::from).collect());
            }
        }
        #[cfg(windows)] { crate::document_files::native_pick_files("图片与附件\0*.png;*.jpg;*.jpeg;*.txt;*.md;*.csv;*.json;*.pdf;*.zip;*.docx;*.xlsx;*.pptx;*.mp3;*.wav;*.mp4\0所有文件\0*.*\0\0", "插入当前文档资源（单项 8 MiB，16 项 / 32 MiB）\0",COUNT_LIMIT) }
        #[cfg(not(windows))] { Err("此版本原生选择暂支持 Windows".into()) }
    }).await.map_err(|_| "资源选择任务失败")??;
    let mut grants=state.0.lock().map_err(|_| "资源授权不可用")?;
    authorize(paths,&mut grants)
}

pub fn dropped(window: &tauri::Window, paths: Vec<PathBuf>, position: tauri::PhysicalPosition<f64>) {
    if window.label() != "main" { return; }
    let state=window.state::<ResourceSelections>();
    if let Ok(mut grants)=state.0.lock() {
        let payload=match authorize(paths,&mut grants) { Ok(items)=>json!({"items":items,"position":position}),Err(error)=>json!({"error":error,"position":position}) };
        let _=window.emit("document-resources-dropped",payload);
    };
}

#[tauri::command]
pub async fn prepare_selected_resource(app: tauri::AppHandle, window: tauri::WebviewWindow, token:String, id:String, name:String, state:tauri::State<'_,ResourceSelections>) -> Result<Value,String> {
    main_window(&window)?; valid_id(&id)?; safe_name(&name)?;
    let selected=state.0.lock().map_err(|_| "资源授权不可用")?.get(&token).cloned().ok_or("读取：资源未经本次选择/系统拖入授权，请重新选择")?;
    let prior=state.1.lock().map_err(|_|"资源任务状态不可用")?.get(&id).copied();
    let size=if crate::asset_files::path(&app,&id)?.with_extension("bin").exists(){prior.ok_or("存储身份已占用")?}else{fs::metadata(&selected).map_err(|_|"读取：所选文件不存在或无权访问")?.len()};
    claim(&app,&state,&id,size)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state=app.state::<ResourceSelections>();let _guard=state.2.lock().map_err(|_|"资源写入锁不可用")?;
        let part=crate::asset_files::path(&app,&id)?; let complete=part.with_extension("bin");
        // Retry uses the immutable managed copy once it exists; source edits cannot change payload.
        if complete.exists() { return finalized(&app,&id,&name); }
        let bytes=read_bounded(&selected,FILE_LIMIT)?; exact_size(bytes.len() as u64,size)?; inspect(&bytes,&name)?;
        // A retry before finalization may replace only this operation's unpublished staging file.
        if part.exists() { fs::remove_file(&part).map_err(|_| "存储：无法清理本项暂存文件")?; }
        let mut file=OpenOptions::new().create_new(true).write(true).open(&part).map_err(|_| "存储：无法创建暂存文件")?;
        file.write_all(&bytes).and_then(|_| file.sync_all()).map_err(|_| "存储：写入或落盘失败")?; drop(file);
        finalized(&app,&id,&name)
    }).await.map_err(|_| "资源准备任务失败")?
}

fn finalized(app:&tauri::AppHandle,id:&str,name:&str)->Result<Value,String> {
    valid_id(id)?;
    let part=crate::asset_files::path(app,id)?; let complete=part.with_extension("bin");
    let bytes=read_bounded(if complete.exists(){&complete}else{&part},FILE_LIMIT)?;
    exact_size(bytes.len() as u64,write_budget(app,id)?)?;
    let mut info=inspect(&bytes,name)?;
    if !complete.exists() {
        // hard_link fails if the destination exists; it never overwrites a completed resource.
        fs::hard_link(&part,&complete).map_err(|_| "存储：完成文件失败；请核实重试")?;
    }
    if part.exists() { fs::remove_file(&part).map_err(|_| "存储：完成后暂存清理失败；请重试核实")?; }
    info["storageId"]=json!(id); info["source"]=json!(format!("mosaicmind-asset://{id}")); Ok(info)
}
#[tauri::command]
pub async fn finalize_document_resource(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,name:String,state:tauri::State<'_,ResourceSelections>)->Result<Value,String> {
    main_window(&window)?;if !state.1.lock().map_err(|_|"资源状态不可用")?.contains_key(&id){return Err("资源未由此会话准备".into());}
    tauri::async_runtime::spawn_blocking(move || {let state=app.state::<ResourceSelections>();let _guard=state.2.lock().map_err(|_|"资源写入锁不可用")?;finalized(&app,&id,&name)}).await.map_err(|_| "资源解码任务失败")?
}
#[tauri::command]
pub async fn inspect_prepared_resource(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,name:String)->Result<Option<Value>,String>{
    main_window(&window)?;valid_id(&id)?;
    tauri::async_runtime::spawn_blocking(move||{
        let state=app.state::<ResourceSelections>();let _guard=state.2.lock().map_err(|_|"资源核实锁不可用")?;
        if !state.1.lock().map_err(|_|"资源状态不可用")?.contains_key(&id){return Ok(None);}
        if !crate::asset_files::path(&app,&id)?.with_extension("bin").exists(){return Ok(None);}
        finalized(&app,&id,&name).map(Some)
    }).await.map_err(|_|"资源核实任务失败")?
}

#[path = "resource_files_access.rs"]
mod access;
pub use access::*;
#[path = "resource_files_map.rs"]
mod maps;
pub use maps::*;
#[path = "resource_public_https.rs"]
mod public_https;
#[path = "resource_external_video.rs"]
mod external_video;
pub use external_video::*;
#[tauri::command]
pub async fn discard_document_resource(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,state:tauri::State<'_,ResourceSelections>)->Result<(),String>{
    main_window(&window)?;valid_id(&id)?;
    if !state.1.lock().map_err(|_|"清理状态不可用")?.contains_key(&id){return Ok(());}
    let instances=app.state::<tauri_plugin_sql::DbInstances>();let dbs=instances.0.read().await;
    let Some(tauri_plugin_sql::DbPool::Sqlite(pool))=dbs.get("sqlite:mosaicmind.db")else{return Err("清理：数据库不可用，保留文件等待核实".into());};
    let source=format!("mosaicmind-asset://{id}");
    let(count,):(i64,)=sqlx::query_as("SELECT (SELECT count(*) FROM document_resource_operations WHERE id=? OR storage_id=?) + (SELECT count(*) FROM asset_records WHERE source=?) + (SELECT count(*) FROM whiteboard_resources WHERE storage_id=? OR id=?)").bind(&id).bind(&id).bind(source).bind(&id).bind(&id).fetch_one(pool).await.map_err(|_|"清理：无法核实关联，已保留文件")?;
    if count!=0{return Ok(());}
    let _guard=state.2.lock().map_err(|_|"清理锁不可用")?;
    let part=crate::asset_files::path(&app,&id)?;
    for path in [&part,&part.with_extension("bin")] {match fs::remove_file(path){Ok(())=>(),Err(e) if e.kind()==std::io::ErrorKind::NotFound=>(),Err(_)=>return Err("清理：本项未提交文件删除失败，可重试".into())}}
    Ok(())
}
#[tauri::command]
pub fn release_document_resources(window:tauri::WebviewWindow,ids:Vec<String>,tokens:Vec<String>,state:tauri::State<'_,ResourceSelections>)->Result<(),String>{
    main_window(&window)?;if ids.len()>16||tokens.len()>16{return Err("释放授权参数超限".into());}
    let mut owned=state.1.lock().map_err(|_|"资源状态不可用")?;for id in ids{valid_id(&id)?;owned.remove(&id);}
    let mut grants=state.0.lock().map_err(|_|"资源状态不可用")?;for token in tokens{grants.remove(&token);}Ok(())
}

#[path = "resource_files_tests.rs"]
#[cfg(test)]
mod tests;
