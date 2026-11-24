use serde_json::{json,Value};
use std::{collections::HashMap,fs::{self,OpenOptions},io::{Read,Write,Seek,SeekFrom},path::PathBuf};
use tauri::Manager;

struct Export { target:PathBuf, stage:PathBuf, identity:(u32,u64), parent_identity:(u32,u64), raw:Vec<u8>, verified:bool, published:bool, finished:Option<bool> }
#[derive(Default)] pub struct MindmapFiles(tauri::async_runtime::Mutex<HashMap<String,Export>>);
pub(crate) fn validate_exchange(v:&Value)->Result<(),String>{
    if v.as_object().is_none_or(|o|o.len()!=3)||v["format"]!="mosaicmind-mindmap"||v["formatVersion"]!=1{return Err("仅支持 mosaicmind-mindmap / formatVersion 1".into());}crate::mindmap::validate(&v["document"])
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
#[cfg(windows)]fn pick(extension:&str)->Result<Option<PathBuf>,String>{
    use windows::{core::{PCWSTR,PWSTR},Win32::UI::Controls::Dialogs::{GetSaveFileNameW,CommDlgExtendedError,OPENFILENAMEW,OFN_EXPLORER,OFN_NOCHANGEDIR,OFN_PATHMUSTEXIST}};use std::os::windows::ffi::OsStringExt;
    let mut buffer=vec![0u16;32768];let initial:Vec<u16>=format!("未命名文档.{extension}").encode_utf16().collect();buffer[..initial.len()].copy_from_slice(&initial);
    let title:Vec<u16>="导出文件（新文件，不覆盖）\0".encode_utf16().collect();let filter:Vec<u16>=format!("导出文件 (*.{extension})\0*.{extension}\0\0").encode_utf16().collect();
    let default_extension:Vec<u16>=format!("{extension}\0").encode_utf16().collect();
    let mut d=OPENFILENAMEW{lStructSize:std::mem::size_of::<OPENFILENAMEW>() as u32,lpstrFile:PWSTR(buffer.as_mut_ptr()),nMaxFile:buffer.len() as u32,lpstrTitle:PCWSTR(title.as_ptr()),lpstrFilter:PCWSTR(filter.as_ptr()),lpstrDefExt:PCWSTR(default_extension.as_ptr()),Flags:OFN_EXPLORER|OFN_NOCHANGEDIR|OFN_PATHMUSTEXIST,..Default::default()};
    if !unsafe{GetSaveFileNameW(&mut d)}.as_bool(){return if unsafe{CommDlgExtendedError()}.0==0{Ok(None)}else{Err("原生对话框失败".into())};}let end=buffer.iter().position(|c|*c==0).ok_or("路径无效")?;Ok(Some(PathBuf::from(std::ffi::OsString::from_wide(&buffer[..end]))))
}
const EXPORT_LIMIT:usize=64*1024*1024;
fn export_payload(exchange:Option<Value>,artifact:Option<Value>)->Result<(Vec<u8>,String),String>{
    match (exchange,artifact) {
        (Some(v),None)=>{validate_exchange(&v)?;let bytes=serde_json::to_vec_pretty(&v).map_err(|_|"Export serialization failed")?;if bytes.len()>crate::mindmap::LIMIT{return Err("Exchange exceeds 8 MiB".into());}Ok((bytes,"mosaicmap".into()))},
        (None,Some(v))=>{
            let format=v["format"].as_str().ok_or("Missing export format")?;
            let data=v["data"].as_array().ok_or("Missing export bytes")?;
            if data.is_empty()||data.len()>EXPORT_LIMIT{return Err("Export must be 1 byte to 64 MiB".into());}
            let bytes:Vec<u8>=data.iter().map(|b|b.as_u64().filter(|n|*n<=255).map(|n|n as u8).ok_or("Invalid export byte")).collect::<Result<_,_>>()?;
            let valid=match format {
                "png"=>bytes.starts_with(b"\x89PNG\r\n\x1a\n"),"jpeg"=>bytes.starts_with(&[255,216,255]),
                "webp"=>bytes.starts_with(b"RIFF")&&bytes.get(8..12)==Some(b"WEBP"),
                "pdf"=>bytes.starts_with(b"%PDF-"),
                "svg"=>std::str::from_utf8(&bytes).is_ok_and(|s|s.starts_with("<svg xmlns=\"http://www.w3.org/2000/svg\"")&&s.ends_with("</svg>")),
                "md"|"html"|"html-plain"|"rtf"|"tex"|"mediawiki"|"rst"|"textile"|"opml"=>std::str::from_utf8(&bytes).is_ok(),
                "drawnix"=>serde_json::from_slice::<Value>(&bytes).is_ok_and(|v| v["type"]=="drawnix" && v["version"]==1 && v["elements"].is_array() && v["viewport"].is_object()),
                "docx"=>bytes.starts_with(b"PK\x03\x04"),"epub"=>bytes.starts_with(b"PK\x03\x04"),_=>false
            };
            if !valid{return Err("Unsupported export format or invalid file signature".into());}
            let extension=match format {"html-plain"=>"html",value=>value};
            Ok((bytes,extension.into()))
        },_=>Err("Provide exactly one export snapshot".into())
    }
}
// Retry only the same owned, pinned staging file. A partial original write can resume;
// a completed but modified file must never be silently repaired or called verified.
fn verify_stage(op:&mut Export)->Result<(),String>{
    let (_,pins)=crate::document_export::pin_directory(op.target.parent().ok_or("父目录无效")?)?;
    if crate::document_export::file_identity(pins.last().ok_or("目录句柄缺失")?)?!=op.parent_identity{return Err("目标目录已替换".into());}
    let mut f=OpenOptions::new().read(true).write(!op.verified).open(&op.stage).map_err(|_|"无法打开本次暂存文件")?;
    if crate::document_export::file_identity(&f)?!=op.identity{return Err("暂存文件被替换".into());}
    let mut read=Vec::new();(&mut f).take((EXPORT_LIMIT+1) as u64).read_to_end(&mut read).map_err(|_|"暂存读取失败")?;
    if op.verified {
        if read!=op.raw{return Err("暂存内容被修改".into());}
    } else {
        if !op.raw.starts_with(&read){return Err("暂存内容不匹配原任务，拒绝重写".into());}
        f.write_all(&op.raw[read.len()..]).and_then(|_|f.sync_all()).map_err(|_|"暂存写入失败；可用原任务重试")?;
        f.seek(SeekFrom::Start(0)).map_err(|_|"暂存定位失败")?;read.clear();
        (&mut f).take((EXPORT_LIMIT+1) as u64).read_to_end(&mut read).map_err(|_|"暂存回读失败")?;
        if read!=op.raw{return Err("暂存回读校验失败".into());}
        op.verified=true;
    }
    Ok(())
}
fn published_result(op: &Export) -> Result<Value,String> {
    use sha2::{Digest,Sha256};
    if !op.published { return Err("文件尚未发布".into()); }
    let (_,pins)=crate::document_export::pin_directory(op.target.parent().ok_or("父目录无效")?)?;
    if crate::document_export::file_identity(pins.last().ok_or("目录句柄缺失")?)?!=op.parent_identity { return Err("目标目录已替换".into()); }
    let mut f=crate::document_files::open_selected(&op.target)?;
    if crate::document_export::file_identity(&f)?!=op.identity { return Err("发布文件已替换".into()); }
    let mut bytes=Vec::new(); (&mut f).take((EXPORT_LIMIT+1) as u64).read_to_end(&mut bytes).map_err(|_|"发布文件回读失败")?;
    if bytes!=op.raw { return Err("发布文件与固定快照不同".into()); }
    Ok(json!({"published":true,"path":op.target.to_string_lossy(),"files":[{"name":op.target.file_name().unwrap_or_default().to_string_lossy(),"sha256":format!("{:x}",Sha256::digest(&bytes)),"size":bytes.len()}]}))
}
#[tauri::command]
pub async fn mindmap_stage_export(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,exchange:Option<Value>,artifact:Option<Value>,state:tauri::State<'_,MindmapFiles>)->Result<Option<Value>,String>{
    if window.label()!="main"{return Err("仅主窗口可导出".into());}crate::resource_files::valid_id(&id)?;
    let (raw,extension)=export_payload(exchange,artifact)?;

    let mut ops=state.0.lock().await;if let Some(op)=ops.get_mut(&id){if op.raw!=raw{return Err("导出身份已绑定其他快照".into());}if op.finished==Some(false){return Err("此导出任务已取消".into());}if !op.published{verify_stage(op)?;}return Ok(Some(json!({"id":id,"path":op.target.to_string_lossy(),"published":op.published})));}if ops.values().filter(|op|op.finished.is_none()).count()>=8{return Err("请先完成已有导出任务".into());}
    if ops.len()>=64 {if let Some(old)=ops.iter().find(|(_,v)|v.finished.is_some()).map(|(k,_)|k.clone()){ops.remove(&old);}}
    while ops.values().map(|op|op.raw.len()).sum::<usize>()+raw.len()>128*1024*1024 || ops.len()>=16 {
        if let Some(old)=ops.iter().find(|(_,v)|v.finished.is_some()).map(|(k,_)|k.clone()){ops.remove(&old);}else{return Err("导出占用超过 128 MiB，请先结束已有导出".into());}
    }
    let fixture=app.config().identifier.starts_with("com.mosaicmind.releasesmoke.mindmap20261022.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t12.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.whiteboard.");let picker_extension=extension.clone();let target=tauri::async_runtime::spawn_blocking(move||{
        if fixture {if let Ok(path)=std::env::var("MOSAICMIND_MAP_EXPORT_FIXTURE"){let path=PathBuf::from(path).with_extension(&picker_extension);return Ok(Some(path));}}
        #[cfg(windows)]{pick(&picker_extension)}
        #[cfg(not(windows))]{Err("文件选择暂支持 Windows".into())}
    }).await.map_err(|_|"导出选择失败")??;let Some(target)=target else{return Ok(None);};
    if !target.extension().is_some_and(|e|e.eq_ignore_ascii_case(&extension))||target.exists(){return Err("请选择所选格式的新文件，不覆盖已有文件".into());}
    let name=target.file_name().ok_or("文件名称无效")?;let (parent,pins)=crate::document_export::pin_directory(target.parent().ok_or("父目录无效")?)?;
    for path in [app.path().app_data_dir(),app.path().app_local_data_dir(),app.path().app_config_dir()].into_iter().flatten(){if let Ok(path)=fs::canonicalize(path){if parent.starts_with(path){return Err("不能导出到应用受管存储".into());}}}
    let parent_identity=crate::document_export::file_identity(pins.last().ok_or("目录句柄缺失")?)?;let target=parent.join(name);let stage=parent.join(format!(".mosaicmap-{id}.tmp"));
    if raw.len()>EXPORT_LIMIT{return Err("导出文件超过 64 MiB".into());}
    let f=OpenOptions::new().read(true).write(true).create_new(true).open(&stage).map_err(|_|"无法创建新暂存文件")?;let identity=crate::document_export::file_identity(&f)?;
    let result=json!({"id":id,"path":target.to_string_lossy(),"published":false});ops.insert(id.clone(),Export{target,stage:stage.clone(),identity,parent_identity,raw:raw.clone(),verified:false,published:false,finished:None});
    drop(f);
    verify_stage(ops.get_mut(&id).ok_or("导出任务不存在")?)?;
    Ok(Some(result))
}
#[tauri::command]
pub async fn mindmap_finish_export(window:tauri::WebviewWindow,id:String,publish:bool,state:tauri::State<'_,MindmapFiles>)->Result<Value,String>{
    if window.label()!="main"{return Err("仅主窗口可发布".into());}let mut ops=state.0.lock().await;let Some(op)=ops.get_mut(&id)else{return if !publish{Ok(json!({"published":false,"path":null}))}else{Err("导出任务不存在".into())};};
    if let Some(finished)=op.finished{if finished!=publish{return Err("此任务已执行另一种结束操作".into());}if publish{return published_result(op);}return Ok(json!({"published":op.published,"path":op.target.to_string_lossy()}));}
    let (_,pins)=crate::document_export::pin_directory(op.target.parent().ok_or("父目录无效")?)?;if crate::document_export::file_identity(pins.last().ok_or("目录句柄缺失")?)?!=op.parent_identity{return Err("目标目录已替换".into());}
    if publish && !op.published {
        verify_stage(op)?;
        let stage=crate::document_files::open_selected(&op.stage)?;if crate::document_export::file_identity(&stage)?!=op.identity{return Err("暂存文件被替换".into());}drop(stage);
        if crate::resource_files::read_bounded(&op.stage,EXPORT_LIMIT as u64)?!=op.raw.as_slice(){return Err("暂存内容被修改".into());}
        // hard_link is atomic and never replaces an existing destination; same volume by construction.
        if op.target.exists(){let target=crate::document_files::open_selected(&op.target)?;if crate::document_export::file_identity(&target)?!=op.identity{return Err("目标已存在，不覆盖".into());}}
        else{fs::hard_link(&op.stage,&op.target).map_err(|_|"发布失败，目标已存在或文件系统不支持原子硬链接；暂存保留")?;}op.published=true;
    }
    if op.stage.exists(){crate::document_export::remove_owned(&op.stage,op.identity)?;}
    op.finished=Some(publish);if publish{return published_result(op);}Ok(json!({"published":op.published,"path":op.target.to_string_lossy()}))
}
#[cfg(test)]mod tests{use super::*;#[test]fn unknown_format_rejected(){assert!(validate_exchange(&json!({"format":"xmind","formatVersion":1,"document":{}})).is_err());assert!(validate_exchange(&json!({"format":"mosaicmind-mindmap","formatVersion":2,"document":{}})).is_err());}}

#[cfg(test)]mod artifact_tests {
    use super::*;
    #[test]fn exact_binary_payload_and_format_guards(){
        for (format,bytes) in [("png",b"\x89PNG\r\n\x1a\n".to_vec()),("jpeg",vec![255,216,255]),("webp",b"RIFFxxxxWEBP".to_vec()),("pdf",b"%PDF-1.4".to_vec()),("svg",b"<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>".to_vec()),("docx",b"PK\x03\x04docx".to_vec()),("epub",b"PK\x03\x04epub".to_vec())]{
            let (raw,extension)=export_payload(None,Some(json!({"format":format,"data":bytes}))).unwrap();assert_eq!(raw,bytes);assert_eq!(extension,format);
        }
        assert!(export_payload(None,Some(json!({"format":"pdf","data":[1,2,3]}))).is_err());
        assert!(export_payload(None,Some(json!({"format":"docx","data":[1,2,3]}))).is_err());
        assert!(export_payload(None,Some(json!({"format":"png","data":[256]}))).is_err());
        assert!(export_payload(None,None).is_err());assert!(export_payload(Some(json!({})),Some(json!({}))).is_err());
    }
}

#[cfg(all(test,windows))]
mod stage_retry_tests {
    use super::*;
    #[test]
    fn partial_original_write_retries_but_verified_tampering_is_rejected() {
        let root=std::env::temp_dir().join(format!("mm-map-export-retry-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir(&root).unwrap();
        let stage=root.join("owned.tmp");
        let f=OpenOptions::new().read(true).write(true).create_new(true).open(&stage).unwrap();
        let identity=crate::document_export::file_identity(&f).unwrap();drop(f);
        let (_,pins)=crate::document_export::pin_directory(&root).unwrap();
        let parent_identity=crate::document_export::file_identity(pins.last().unwrap()).unwrap();drop(pins);
        let mut op=Export{target:root.join("result.pdf"),stage:stage.clone(),identity,parent_identity,raw:b"%PDF-original snapshot".to_vec(),verified:false,published:false,finished:None};
        fs::write(&stage,b"%PDF-").unwrap();
        verify_stage(&mut op).unwrap();assert!(op.verified);assert_eq!(fs::read(&stage).unwrap(),op.raw);
        verify_stage(&mut op).unwrap();
        fs::write(&stage,b"%PDF-tampered").unwrap();assert!(verify_stage(&mut op).is_err());
        op.verified=false;assert!(verify_stage(&mut op).is_err());assert_eq!(fs::read(&stage).unwrap(),b"%PDF-tampered");
        let held=root.join("held.tmp");fs::rename(&stage,&held).unwrap();
        fs::write(&stage,b"%PDF-").unwrap();assert!(verify_stage(&mut op).is_err());
        assert_eq!(fs::read(&stage).unwrap(),b"%PDF-");
        fs::remove_file(&stage).unwrap();fs::remove_file(&held).unwrap();fs::remove_dir(&root).unwrap();
    }
}

#[cfg(all(test,windows))]
mod published_readback_tests {
    use super::*;
    #[test]
    fn published_source_is_read_back_and_tampering_or_replacement_is_rejected() {
        let root=std::env::temp_dir().join(format!("mm-mcp-map-published-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir(&root).unwrap();
        let target=root.join("map.mosaicmap"); let raw=b"synthetic fixed source".to_vec(); fs::write(&target,&raw).unwrap();
        let f=crate::document_files::open_selected(&target).unwrap(); let identity=crate::document_export::file_identity(&f).unwrap(); drop(f);
        let (_,pins)=crate::document_export::pin_directory(&root).unwrap(); let parent_identity=crate::document_export::file_identity(pins.last().unwrap()).unwrap(); drop(pins);
        let op=Export{target:target.clone(),stage:root.join("owned.tmp"),identity,parent_identity,raw,verified:true,published:true,finished:Some(true)};
        let verified=published_result(&op).unwrap(); assert_eq!(verified["published"],true); assert_eq!(verified["files"][0]["size"],22); assert_eq!(verified["files"][0]["sha256"].as_str().unwrap().len(),64);
        fs::write(&target,b"changed by another writer").unwrap(); assert!(published_result(&op).is_err());
        let old=root.join("held.mosaicmap"); fs::rename(&target,&old).unwrap(); fs::write(&target,&op.raw).unwrap(); assert!(published_result(&op).is_err());
        fs::remove_file(&target).unwrap(); fs::remove_file(&old).unwrap(); fs::remove_dir(&root).unwrap();
    }
}
