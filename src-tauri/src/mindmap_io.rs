use serde_json::{json,Value};
use std::{collections::HashMap,fs::{self,OpenOptions},io::{Read,Write},path::PathBuf};
use tauri::Manager;

struct Export { target:PathBuf, stage:PathBuf, identity:(u32,u64), parent_identity:(u32,u64), raw:String, published:bool, finished:Option<bool> }
#[derive(Default)] pub struct MindmapFiles(tauri::async_runtime::Mutex<HashMap<String,Export>>);
pub(crate) fn validate_exchange(v:&Value)->Result<(),String>{
    if v.as_object().is_none_or(|o|o.len()!=3)||v["format"]!="mosaicmind-mindmap"||v["formatVersion"]!=1{return Err("仅支持 mosaicmind-mindmap / formatVersion 1（无资源）".into());}crate::mindmap::validate(&v["document"])
}
#[tauri::command]
pub async fn mindmap_pick_import(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<Option<Value>,String>{
    if window.label()!="main"{return Err("仅主窗口可导入".into());}
    let fixture=app.config().identifier.starts_with("com.mosaicmind.releasesmoke.mindmap20261022.");
    tauri::async_runtime::spawn_blocking(move||{
        let paths=if fixture && std::env::var("MOSAICMIND_MAP_IMPORT_FIXTURE").is_ok(){vec![PathBuf::from(std::env::var("MOSAICMIND_MAP_IMPORT_FIXTURE").unwrap())]}else{
            #[cfg(windows)]{crate::document_files::native_pick_files("MosaicMind (*.mosaicmap)\0*.mosaicmap\0\0","导入独立导图副本\0",1)?}
            #[cfg(not(windows))]{return Err("文件选择暂支持 Windows".into());}
        };
        let Some(path)=paths.first()else{return Ok(None);};if paths.len()!=1||!path.extension().is_some_and(|e|e.eq_ignore_ascii_case("mosaicmap")){return Err("请选择一个 .mosaicmap 文件".into());}
        let path=crate::document_files::validate_file_path(path)?;let mut file=crate::document_files::open_selected(&path)?;
        #[cfg(windows)]if crate::document_files::handle_path(&file)?!=path{return Err("所选文件已变化".into());}
        let mut bytes=vec![];(&mut file).take((crate::mindmap::LIMIT+4096) as u64).read_to_end(&mut bytes).map_err(|_|"读取失败")?;
        if bytes.len()>crate::mindmap::LIMIT{return Err("交换文件最多 8 MiB".into());}let value:Value=serde_json::from_slice(&bytes).map_err(|_|"文件不是合法 UTF-8 JSON")?;validate_exchange(&value)?;
        Ok(Some(json!({"name":path.file_name().unwrap_or_default().to_string_lossy(),"exchange":value})))
    }).await.map_err(|_|"选择任务失败".to_string())?
}
#[cfg(windows)]fn pick()->Result<Option<PathBuf>,String>{
    use windows::{core::{PCWSTR,PWSTR},Win32::UI::Controls::Dialogs::{GetSaveFileNameW,CommDlgExtendedError,OPENFILENAMEW,OFN_EXPLORER,OFN_NOCHANGEDIR,OFN_PATHMUSTEXIST}};use std::os::windows::ffi::OsStringExt;
    let mut buffer=vec![0u16;32768];let initial:Vec<u16>="未命名导图.mosaicmap".encode_utf16().collect();buffer[..initial.len()].copy_from_slice(&initial);
    let title:Vec<u16>="导出独立导图（新文件，不覆盖）\0".encode_utf16().collect();let filter:Vec<u16>="MosaicMind (*.mosaicmap)\0*.mosaicmap\0\0".encode_utf16().collect();
    let mut d=OPENFILENAMEW{lStructSize:std::mem::size_of::<OPENFILENAMEW>() as u32,lpstrFile:PWSTR(buffer.as_mut_ptr()),nMaxFile:buffer.len() as u32,lpstrTitle:PCWSTR(title.as_ptr()),lpstrFilter:PCWSTR(filter.as_ptr()),Flags:OFN_EXPLORER|OFN_NOCHANGEDIR|OFN_PATHMUSTEXIST,..Default::default()};
    if !unsafe{GetSaveFileNameW(&mut d)}.as_bool(){return if unsafe{CommDlgExtendedError()}.0==0{Ok(None)}else{Err("原生对话框失败".into())};}let end=buffer.iter().position(|c|*c==0).ok_or("路径无效")?;Ok(Some(PathBuf::from(std::ffi::OsString::from_wide(&buffer[..end]))))
}
#[tauri::command]
pub async fn mindmap_stage_export(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,exchange:Value,state:tauri::State<'_,MindmapFiles>)->Result<Option<Value>,String>{
    if window.label()!="main"{return Err("仅主窗口可导出".into());}crate::resource_files::valid_id(&id)?;validate_exchange(&exchange)?;
    let mut ops=state.0.lock().await;if let Some(op)=ops.get(&id){if serde_json::from_str::<Value>(&op.raw).ok()!=Some(exchange){return Err("导出身份已绑定其他快照".into());}return Ok(Some(json!({"id":id,"path":op.target.to_string_lossy(),"published":op.published})));}if ops.values().filter(|op|op.finished.is_none()).count()>=8{return Err("请先完成已有导出任务".into());}
    if ops.len()>=64 {if let Some(old)=ops.iter().find(|(_,v)|v.finished.is_some()).map(|(k,_)|k.clone()){ops.remove(&old);}}
    let fixture=app.config().identifier.starts_with("com.mosaicmind.releasesmoke.mindmap20261022.");let target=tauri::async_runtime::spawn_blocking(move||{
        if fixture {if let Ok(path)=std::env::var("MOSAICMIND_MAP_EXPORT_FIXTURE"){return Ok(Some(PathBuf::from(path)));}}
        #[cfg(windows)]{pick()}
        #[cfg(not(windows))]{Err("文件选择暂支持 Windows".into())}
    }).await.map_err(|_|"导出选择失败")??;let Some(target)=target else{return Ok(None);};
    if !target.extension().is_some_and(|e|e.eq_ignore_ascii_case("mosaicmap"))||target.exists(){return Err("请选择不存在的 .mosaicmap 新文件，不覆盖已有文件".into());}
    let name=target.file_name().ok_or("文件名称无效")?;let (parent,pins)=crate::document_export::pin_directory(target.parent().ok_or("父目录无效")?)?;
    for path in [app.path().app_data_dir(),app.path().app_local_data_dir(),app.path().app_config_dir()].into_iter().flatten(){if let Ok(path)=fs::canonicalize(path){if parent.starts_with(path){return Err("不能导出到应用受管存储".into());}}}
    let parent_identity=crate::document_export::file_identity(pins.last().ok_or("目录句柄缺失")?)?;let target=parent.join(name);let stage=parent.join(format!(".mosaicmap-{id}.tmp"));let raw=serde_json::to_string_pretty(&exchange).map_err(|_|"序列化失败")?;
    if raw.len()>crate::mindmap::LIMIT{return Err("交换文件超过 8 MiB".into());}
    let mut f=OpenOptions::new().read(true).write(true).create_new(true).open(&stage).map_err(|_|"无法创建新暂存文件")?;let identity=crate::document_export::file_identity(&f)?;
    let result=json!({"id":id,"path":target.to_string_lossy(),"published":false});ops.insert(id.clone(),Export{target,stage:stage.clone(),identity,parent_identity,raw:raw.clone(),published:false,finished:None});
    f.write_all(raw.as_bytes()).and_then(|_|f.sync_all()).map_err(|_|"暂存写入失败，未发布；可取消并清理本次暂存")?;drop(f);
    let read=crate::resource_files::read_bounded(&stage,crate::mindmap::LIMIT as u64)?;if read!=raw.as_bytes(){return Err("暂存回读校验失败，可取消清理".into());}validate_exchange(&serde_json::from_slice(&read).map_err(|_|"暂存损坏")?)?;
    Ok(Some(result))
}
#[tauri::command]
pub async fn mindmap_finish_export(window:tauri::WebviewWindow,id:String,publish:bool,state:tauri::State<'_,MindmapFiles>)->Result<Value,String>{
    if window.label()!="main"{return Err("仅主窗口可发布".into());}let mut ops=state.0.lock().await;let Some(op)=ops.get_mut(&id)else{return if !publish{Ok(json!({"published":false,"path":null}))}else{Err("导出任务不存在".into())};};
    if let Some(finished)=op.finished{if finished!=publish{return Err("此任务已执行另一种结束操作".into());}return Ok(json!({"published":op.published,"path":op.target.to_string_lossy()}));}
    let (_,pins)=crate::document_export::pin_directory(op.target.parent().ok_or("父目录无效")?)?;if crate::document_export::file_identity(pins.last().ok_or("目录句柄缺失")?)?!=op.parent_identity{return Err("目标目录已替换".into());}
    if publish && !op.published {
        let stage=crate::document_files::open_selected(&op.stage)?;if crate::document_export::file_identity(&stage)?!=op.identity{return Err("暂存文件被替换".into());}drop(stage);
        if crate::resource_files::read_bounded(&op.stage,crate::mindmap::LIMIT as u64)?!=op.raw.as_bytes(){return Err("暂存内容被修改".into());}
        // hard_link is atomic and never replaces an existing destination; same volume by construction.
        if op.target.exists(){let target=crate::document_files::open_selected(&op.target)?;if crate::document_export::file_identity(&target)?!=op.identity{return Err("目标已存在，不覆盖".into());}}
        else{fs::hard_link(&op.stage,&op.target).map_err(|_|"发布失败，目标已存在或文件系统不支持原子硬链接；暂存保留")?;}op.published=true;
    }
    if op.stage.exists(){crate::document_export::remove_owned(&op.stage,op.identity)?;}
    op.finished=Some(publish);Ok(json!({"published":op.published,"path":op.target.to_string_lossy()}))
}
#[cfg(test)]mod tests{use super::*;#[test]fn unknown_format_rejected(){assert!(validate_exchange(&json!({"format":"xmind","formatVersion":1,"document":{}})).is_err());assert!(validate_exchange(&json!({"format":"mosaicmind-mindmap","formatVersion":2,"document":{}})).is_err());}}
