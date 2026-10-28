// T9: session-scoped export receipts. No business writes and no crash recovery claims.
use std::{collections::{HashMap,HashSet},fs::{self,File,OpenOptions},io::Write,path::{Component,Path,PathBuf}};
use serde_json::{Value,json};
use sha2::{Digest,Sha256};
use tauri::{Manager,Emitter};
use crate::{document_files::validate_file_path,resource_files::{valid_id,read_bounded,FILE_LIMIT}};
#[cfg(windows)]use crate::document_files::handle_path;
#[cfg(not(windows))]fn handle_path(_file:&File)->Result<PathBuf,String>{Err("导出暂支持 Windows".into())}
#[cfg(not(windows))]pub(crate) fn file_identity(_file:&File)->Result<(u32,u64),String>{Err("导出暂支持 Windows".into())}
#[cfg(not(windows))]pub(crate) fn remove_owned(_path:&Path,_expected:(u32,u64))->Result<(),String>{Err("导出暂支持 Windows".into())}
#[cfg(not(windows))]fn remove_directory_owned(_path:&Path,_expected:(u32,u64))->Result<(),String>{Err("导出暂支持 Windows".into())}
#[cfg(not(windows))]fn publish_directory(_stage:&Path,_target:&Path,_expected:(u32,u64))->Result<(),String>{Err("导出暂支持 Windows".into())}
const SOURCE_LIMIT:usize=4_000_000;
const TOTAL_LIMIT:u64=32*1024*1024;
#[derive(Default)]
pub struct Exports(tauri::async_runtime::Mutex<HashMap<String,Operation>>);
struct Operation { request:Value,parent:PathBuf,parent_identity:(u32,u64),name:String,stage:PathBuf,stage_identity:Option<(u32,u64)>,state:String,files:Vec<(String,String,u64)>,identities:HashMap<String,(u32,u64)>,issues:Vec<Value>,resources:Option<Vec<(String,Result<(String,String,String,i64),String>)>>,partial:Option<bool>,stage_owned:bool }
#[cfg(windows)]pub(crate) fn file_identity(file:&File)->Result<(u32,u64),String>{
    use std::os::windows::io::AsRawHandle;use windows::Win32::{Foundation::HANDLE,Storage::FileSystem::{GetFileInformationByHandle,BY_HANDLE_FILE_INFORMATION}};
    let mut info=BY_HANDLE_FILE_INFORMATION::default();unsafe{GetFileInformationByHandle(HANDLE(file.as_raw_handle()),&mut info)}.map_err(|_|"无法核实文件归属")?;
    Ok((info.dwVolumeSerialNumber,(u64::from(info.nFileIndexHigh)<<32)|u64::from(info.nFileIndexLow)))
}
#[cfg(windows)]pub(crate) fn remove_owned(path:&Path,expected:(u32,u64))->Result<(),String>{
    use std::os::windows::{fs::OpenOptionsExt,io::AsRawHandle};use windows::Win32::{Foundation::HANDLE,Storage::FileSystem::{SetFileInformationByHandle,FileDispositionInfo,FILE_DISPOSITION_INFO}};
    validate_file_path(path)?;
    let file=OpenOptions::new().read(true).access_mode(0x80000000|0x00010000).share_mode(3).open(path).map_err(|_|"清理无法锁定本项文件")?;
    if file_identity(&file)?!=expected{return Err("清理拒绝非本次操作创建的替换文件".into());}
    let info=FILE_DISPOSITION_INFO{DeleteFile:true};
    unsafe{SetFileInformationByHandle(HANDLE(file.as_raw_handle()),FileDispositionInfo,&info as *const _ as _,std::mem::size_of_val(&info) as u32)}.map_err(|_|"本项暂存清理失败，可重试".into())
}
#[cfg(windows)]fn open_owned_directory(path:&Path,expected:(u32,u64))->Result<File,String>{
    use std::os::windows::fs::{OpenOptionsExt,MetadataExt};
    let file=OpenOptions::new().read(true).access_mode(0x80000000|0x00010000).share_mode(3).custom_flags(0x02000000|0x00200000).open(path).map_err(|_|"无法锁定本次暂存目录")?;
    let meta=file.metadata().map_err(|_|"无法检查暂存目录")?;
    if !meta.is_dir()||meta.file_attributes()&0x400!=0||file_identity(&file)?!=expected{return Err("暂存目录被替换，拒绝操作".into());}Ok(file)
}
#[cfg(windows)]fn remove_directory_owned(path:&Path,expected:(u32,u64))->Result<(),String>{
    use std::os::windows::io::AsRawHandle;use windows::Win32::{Foundation::HANDLE,Storage::FileSystem::{SetFileInformationByHandle,FileDispositionInfo,FILE_DISPOSITION_INFO}};
    let file=open_owned_directory(path,expected)?;let info=FILE_DISPOSITION_INFO{DeleteFile:true};
    unsafe{SetFileInformationByHandle(HANDLE(file.as_raw_handle()),FileDispositionInfo,&info as *const _ as _,std::mem::size_of_val(&info) as u32)}.map_err(|_|"暂存目录清理失败或含非本次内容".into())
}
fn main(window:&tauri::WebviewWindow)->Result<(),String>{if window.label()=="main"{Ok(())}else{Err("仅主窗口可导出".into())}}
fn string<'a>(v:&'a Value,key:&str)->Result<&'a str,String>{v[key].as_str().ok_or(format!("导出参数 {key} 无效"))}
fn digest(bytes:&[u8])->String{format!("{:x}",Sha256::digest(bytes))}
fn safe_name(value:&str)->bool{
    !value.is_empty()&&value.encode_utf16().count()<=120&&!value.to_ascii_lowercase().starts_with(".mosaicmind-export-")&&!value.ends_with(['.',' '])&&!value.chars().any(|c|c.is_control()||"<>:\"/\\|?*".contains(c))&&!matches!(value,"."|"..")&&{
        let base=value.split('.').next().unwrap_or("").trim_end_matches(' ').to_ascii_uppercase();
        !matches!(base.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"CLOCK$"|"CONIN$"|"CONOUT$")&&!(["COM","LPT"].iter().any(|prefix|base.strip_prefix(prefix).is_some_and(|suffix|suffix.chars().count()==1&&"123456789¹²³".contains(suffix))))
    }
}
fn filename(value:&str)->String{
    let mut name=String::new(); for c in value.chars(){let c=if c.is_control()||"<>:\"/\\|?*".contains(c){'_'}else{c};if name.encode_utf16().count()+c.len_utf16()>96{break;}name.push(c);}
    let name=name.trim_end_matches(['.',' ']); if safe_name(name){name.to_owned()}else{format!("文档_{}",name.trim_matches('.'))}
}
fn unique_name(value:&str,used:&mut HashSet<String>)->String{
    let clean=filename(value); let path=Path::new(&clean);let stem=path.file_stem().unwrap_or_default().to_string_lossy();let ext=path.extension().map(|e|format!(".{}",e.to_string_lossy())).unwrap_or_default();
    let mut name=clean.clone();let mut n=2;while !used.insert(name.to_lowercase()){name=format!("{stem} ({n}){ext}");n+=1;}name
}
fn uri(value:&str)->String{let mut result=String::new();for b in value.bytes(){if b.is_ascii_alphanumeric()||b"-._~".contains(&b){result.push(b as char);}else{result.push_str(&format!("%{b:02X}"));}}result}

// Pin every ancestor with delete sharing denied on Windows. No rename/reparse swap can redirect
// staging/publication while these handles live. Re-open and compare canonical paths each command.
pub(crate) fn pin_directory(path:&Path)->Result<(PathBuf,Vec<File>),String>{
    if !path.is_absolute()||path.components().any(|c|matches!(c,Component::ParentDir|Component::CurDir)){return Err("目标目录拒绝相对路径或穿越".into());}
    let mut current=PathBuf::new();let mut pins=vec![];
    for component in path.components(){current.push(component);if matches!(component,Component::Prefix(_)){continue;}
        let meta=fs::symlink_metadata(&current).map_err(|_|"目标目录不存在或无权访问")?;
        #[cfg(windows)] {use std::os::windows::fs::MetadataExt;if meta.file_attributes()&0x400!=0{return Err("目标拒绝 Windows 重解析点".into());}}
        if meta.file_type().is_symlink()||!meta.is_dir(){return Err("目标必须是无符号链接的普通目录".into());}
        let mut options=OpenOptions::new();options.read(true);
        #[cfg(windows)]{use std::os::windows::fs::OpenOptionsExt;options.custom_flags(0x02000000).share_mode(3);}
        let file=options.open(&current).map_err(|_|"目标目录无法锁定，请关闭占用后重试")?;
        if handle_path(&file)?!=fs::canonicalize(&current).map_err(|_|"目标目录变化")?{return Err("目标目录在操作期间变化".into());}pins.push(file);
    }
    Ok((fs::canonicalize(path).map_err(|_|"目标无法规范化")?,pins))
}
fn pinned_parent(op:&Operation)->Result<Vec<File>,String>{
    let (path,pins)=pin_directory(&op.parent)?;
    if path!=op.parent||file_identity(pins.last().ok_or("目标目录句柄缺失")?)?!=op.parent_identity{return Err("授权目标目录已被替换".into());}Ok(pins)
}
fn pinned_stage(op:&Operation)->Result<Vec<File>,String>{
    let (path,pins)=pin_directory(&op.stage)?;
    if path!=op.stage||Some(file_identity(pins.last().ok_or("暂存目录句柄缺失")?)?)!=op.stage_identity{return Err("暂存目录已被替换，拒绝清理或发布".into());}Ok(pins)
}
fn create_stage(op:&mut Operation)->Result<Vec<File>,String>{
    fs::create_dir(&op.stage).map_err(|_|"创建目标同文件系统暂存失败")?;op.stage_owned=true;
    let (_,pins)=pin_directory(&op.stage)?;op.stage_identity=Some(file_identity(pins.last().ok_or("暂存目录句柄缺失")?)?);Ok(pins)
}
fn validate_request(request:&Value)->Result<(),String>{
    valid_id(string(request,"id")?)?;valid_id(string(request,"noteId")?)?;
    if !request["projectId"].is_null(){valid_id(string(request,"projectId")?)?;}
    let source=string(request,"source")?;if source.len()>SOURCE_LIMIT{return Err("导出正文最多 4 MB".into());}
    if !matches!(string(request,"mode")?,"markdown"|"bundle")||request["bom"].as_bool().is_none()||!matches!(string(request,"eol")?,"lf"|"crlf"){return Err("导出模式/字节政策无效".into());}
    let targets=request["targets"].as_array().ok_or("缺少引用快照")?;
    if targets.len()>4096{return Err("导出最多 4096 个引用目标".into());}
    let mut end=0usize;
    let utf16:Vec<u16>=source.encode_utf16().collect();
    for t in targets{let a=t["start"].as_u64().ok_or("引用位置无效")? as usize;let b=t["end"].as_u64().ok_or("引用位置无效")? as usize;
        if a<end||a>b||b>utf16.len()||String::from_utf16(&utf16[a..b]).ok().as_deref()!=Some(string(t,"raw")?){return Err("引用目标位置不匹配固定源码".into());}end=b;
    }Ok(())
}
#[cfg(windows)]
fn pick(name:&str)->Result<Option<PathBuf>,String>{
    use windows::{core::{PCWSTR,PWSTR},Win32::UI::Controls::Dialogs::{GetSaveFileNameW,CommDlgExtendedError,OPENFILENAMEW,OFN_EXPLORER,OFN_NOCHANGEDIR,OFN_PATHMUSTEXIST}};
    use std::os::windows::ffi::OsStringExt;
    let mut buffer=vec![0u16;32768];let initial:Vec<u16>=name.encode_utf16().collect();buffer[..initial.len()].copy_from_slice(&initial);
    let title:Vec<u16>="选择导出位置和新名称（文档包将创建同名目录，不覆盖）\0".encode_utf16().collect();
    let mut dialog=OPENFILENAMEW{lStructSize:std::mem::size_of::<OPENFILENAMEW>() as u32,lpstrFile:PWSTR(buffer.as_mut_ptr()),nMaxFile:buffer.len() as u32,lpstrTitle:PCWSTR(title.as_ptr()),Flags:OFN_EXPLORER|OFN_NOCHANGEDIR|OFN_PATHMUSTEXIST,..Default::default()};
    if !unsafe{GetSaveFileNameW(&mut dialog)}.as_bool(){return if unsafe{CommDlgExtendedError()}.0==0{Ok(None)}else{Err("系统导出对话框失败".into())};}
    let len=buffer.iter().position(|c|*c==0).ok_or("目标名称无效")?;Ok(Some(PathBuf::from(std::ffi::OsString::from_wide(&buffer[..len]))))
}
fn summary(op:&Operation)->Value{json!({"state":op.state,"name":op.name,"location":op.parent.join(&op.name).to_string_lossy(),"issues":op.issues,"completed":op.files.len(),"files":op.files.iter().map(|(name,hash,size)|json!({"name":name,"sha256":hash,"size":size})).collect::<Vec<_>>()})}
#[tauri::command]
pub async fn select_document_export(app:tauri::AppHandle,window:tauri::WebviewWindow,request:Value,state:tauri::State<'_,Exports>)->Result<Option<Value>,String>{
    main(&window)?;validate_request(&request)?;let id=string(&request,"id")?.to_owned();
    let mut ops=state.0.lock().await;if let Some(op)=ops.get(&id){if op.request!=request{return Err("导出身份已绑定其他快照".into());}return Ok(Some(summary(op)));}
    if ops.len()>=16{return Err("请先关闭已结束的导出结果".into());}
    let suggested=filename(string(&request,"title")?);let suggested=if request["mode"]=="markdown"{format!("{suggested}.md")}else{suggested};
    let fixture=app.config().identifier.starts_with("com.mosaicmind.releasesmoke.mindmap20261022.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t9.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t10.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t11.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t12.")));
    let destination=tauri::async_runtime::spawn_blocking(move||{
        if fixture{if let Ok(path)=std::env::var("MOSAICMIND_EXPORT_SAVE_FIXTURE"){return serde_json::from_slice::<Option<String>>(&read_bounded(Path::new(&path),65536)?).map(|v|v.map(PathBuf::from)).map_err(|_|"导出测试清单无效".into());}}
        #[cfg(windows)]{pick(&suggested)}
        #[cfg(not(windows))]{let _=suggested;Err("此版本导出选择暂支持 Windows".into())}
    }).await.map_err(|_|"导出选择任务失败")??;
    let Some(target)=destination else{return Ok(None);};
    if !target.is_absolute()||target.components().any(|c|matches!(c,Component::ParentDir|Component::CurDir)){return Err("目标路径拒绝穿越".into());}
    let name=target.file_name().ok_or("目标名称无效")?.to_string_lossy().into_owned();if !safe_name(&name){return Err("名称无效：请使用不含保留名、尾点或路径符号的 120 字符内新名称".into());}
    if request["mode"]=="markdown"&&!name.to_lowercase().ends_with(".md"){return Err("Markdown 导出须使用 .md 扩展名".into());}
    let (parent,_pins)=pin_directory(target.parent().ok_or("目标目录无效")?)?;
    for forbidden in [app.path().app_data_dir(),app.path().app_local_data_dir(),app.path().app_config_dir()]{if let Ok(path)=forbidden{if let Ok(path)=fs::canonicalize(path){if parent.starts_with(path){return Err("禁止导出到应用数据库或受管存储目录".into());}}}}
    if parent.join(&name).symlink_metadata().is_ok(){return Err("名称冲突：目标已存在，未覆盖；请选择新名称".into());}
    let stage=parent.join(format!(".mosaicmind-export-{id}"));
    if stage.symlink_metadata().is_ok(){return Err("暂存名称已占用，未接管旧内容".into());}
    let parent_identity=file_identity(_pins.last().ok_or("目标目录句柄缺失")?)?;
    let op=Operation{request,parent,parent_identity,name,stage,stage_identity:None,state:"authorized".into(),files:vec![],identities:HashMap::new(),issues:vec![],resources:None,partial:None,stage_owned:false};let result=summary(&op);ops.insert(id,op);Ok(Some(result))
}
fn write_verified(op:&mut Operation,name:&str,bytes:&[u8])->Result<(),String>{
    let target=op.stage.join(name);let mut file=OpenOptions::new().create_new(true).write(true).open(&target).map_err(|_|"写入：名称占用或无法创建暂存文件")?;
    op.files.push((name.to_owned(),digest(bytes),bytes.len() as u64));
    op.identities.insert(name.to_owned(),file_identity(&file)?);
    if handle_path(&file)?!=target{return Err("写入目标路径变化".into());}
    file.write_all(bytes).and_then(|_|file.sync_all()).map_err(|_|"写入或同步失败，保留暂存供安全清理")?;drop(file);
    let actual=read_bounded(&target,bytes.len() as u64)?;if actual!=bytes{return Err("写入后完整字节校验失败".into());}Ok(())
}
fn clean(op:&mut Operation)->Result<(),String>{
    if !op.stage_owned{return Ok(());}
    let _parent_pins=pinned_parent(op)?;let pins=pinned_stage(op)?;
    for (name,_,_) in &op.files{let target=op.stage.join(name);if target.symlink_metadata().is_ok(){remove_owned(&target,*op.identities.get(name).ok_or("清理缺少本项文件归属收据")?)?;}}
    if !matches!(op.state.as_str(),"published"|"partial"){op.files.clear();}drop(pins);remove_directory_owned(&op.stage,op.stage_identity.ok_or("缺少暂存目录归属")?)?;op.stage_owned=false;Ok(())
}
fn check_files(op:&Operation,root:&Path)->Result<(),String>{
    let (_,pins)=pin_directory(root)?;
    if fs::read_dir(root).map_err(|_|"无法核实导出目录")?.count()!=op.files.len(){return Err("导出目录包含未登记内容，结果未确认".into());}
    for(name,hash,size) in &op.files{let path=root.join(name);let file=crate::document_files::open_selected(&validate_file_path(&path)?)?;
        if op.identities.get(name)!=Some(&file_identity(&file)?){return Err("导出文件被替换，结果未确认".into());}drop(file);
        let bytes=read_bounded(&path,*size)?;if bytes.len() as u64!=*size||digest(&bytes)!=*hash{return Err("导出文件哈希或长度不匹配，结果未确认".into());}}
    drop(pins);Ok(())
}
fn issue(index:usize,reason:&str)->Value{json!({"reference":index+1,"reason":reason})}
#[tauri::command]
pub async fn prepare_document_export(app:tauri::AppHandle,window:tauri::WebviewWindow,id:String,state:tauri::State<'_,Exports>)->Result<Value,String>{
    main(&window)?;valid_id(&id)?;let mut ops=state.0.lock().await;let op=ops.get_mut(&id).ok_or("导出授权不存在")?;
    if matches!(op.state.as_str(),"published"|"partial"|"publishing"|"unknown"|"cancelled"){return Err("本导出已发布、取消或须先核实".into());}
    let _parent_pins=pinned_parent(op)?;
    let note=string(&op.request,"noteId")?.to_owned();
    {let instances=app.state::<tauri_plugin_sql::DbInstances>();let dbs=instances.0.read().await;
        let Some(tauri_plugin_sql::DbPool::Sqlite(pool))=dbs.get("sqlite:mosaicmind.db")else{return Err("导出数据库关联不可用".into());};
        let project:Option<(Option<String>,)>=sqlx::query_as("SELECT project_id FROM notes WHERE id=?").bind(&note).fetch_optional(pool).await.map_err(|_|"无法核实导出文档身份")?;
        if project.map(|p|p.0)!=Some(op.request["projectId"].as_str().map(str::to_owned)){return Err("固定文档或项目归属已变化".into());}
    }
    if op.resources.is_none(){
        let mut resources=vec![];let mut ids=HashSet::new();let mut total=0u64;
        if op.request["mode"]=="bundle"{for t in op.request["targets"].as_array().ok_or("引用快照无效")?{if let Some(id)=t["url"].as_str().and_then(|u|u.strip_prefix("mosaicmind-resource:")){if ids.insert(id.to_owned()){
            if ids.len()>16{return Err("资源包最多 16 个不同逻辑资源".into());}
            let info=crate::resource_files::resolve(&app,&note,id).await;
            if let Ok((_,_,_,size))=&info{if *size<1||*size as u64>FILE_LIMIT{return Err("资源单项超过 8 MiB 或大小无效".into());}total+=*size as u64;if total>TOTAL_LIMIT{return Err("资源总量超过 32 MiB".into());}}
            resources.push((id.to_owned(),info));
        }}}}
        op.resources=Some(resources);
    }
    clean(op)?;let stage_pins=create_stage(op)?;op.issues.clear();op.state="preparing".into();
    let result=async{
        let mut mapping=HashMap::new();let mut hashes:HashMap<String,String>=HashMap::new();let mut used=HashSet::from(["document.md".into(),"issues.json".into()]);
        for (index,(resource,info)) in op.resources.clone().unwrap_or_default().into_iter().enumerate(){
            let copied=async{
                let expected=info?;let current=crate::resource_files::resolve(&app,&note,&resource).await?;if current!=expected{return Err("资源关联/存储映射已变化，固定快照拒绝读取".into());}
                let(bytes,meta)=crate::resource_files::resource_bytes(&app,&note,&resource).await?;
                if bytes.len() as i64!=expected.3||digest(&bytes)!=expected.2{return Err("资源完整校验失败".into());}
                if let Some(name)=hashes.get(&expected.2){return Ok(name.clone());}
                let name=unique_name(meta["name"].as_str().ok_or("资源名称无效")?,&mut used);write_verified(op,&name,&bytes)?;hashes.insert(expected.2,name.clone());Ok::<String,String>(name)
            }.await;
            match copied{Ok(name)=>{mapping.insert(resource,name);},Err(error)=>{op.issues.push(json!({"resource":resource,"reason":format!("受管资源未携带：{error}")}));}}
            let _=app.emit("document-export-progress",json!({"id":id,"completed":index+1,"total":op.resources.as_ref().map_or(0,Vec::len),"stage":"读取 / 校验 / 暂存资源"}));
        }
        let source=string(&op.request,"source")?;let mut source16:Vec<u16>=source.encode_utf16().collect();
        if op.request["mode"]=="bundle"{
            let targets=op.request["targets"].as_array().ok_or("引用无效")?;
            for(index,target) in targets.iter().enumerate().rev(){let url=string(target,"url")?;
                if let Some(resource)=url.strip_prefix("mosaicmind-resource:"){
                    if let Some(name)=mapping.get(resource){let a=target["start"].as_u64().ok_or("位置无效")? as usize;let b=target["end"].as_u64().ok_or("位置无效")? as usize;source16.splice(a..b,uri(name).encode_utf16());}
                }else if !url.starts_with('#'){op.issues.push(issue(index,"外部、相对、file: 或未知引用保留原文；未读取、未下载或离线携带"));}
            }
            if op.request["rejected"].as_u64().unwrap_or(0)>0{op.issues.push(json!({"reason":"部分 AST 目标无法安全定位，保留原文，未携带"}));}
        }
        let source=String::from_utf16(&source16).map_err(|_|"UTF-16 引用偏移切断字符")?;
        let body=if op.request["bom"]==true{format!("\u{feff}{source}")}else{source};
        write_verified(op,"document.md",body.as_bytes())?;
        if op.request["mode"]=="bundle"{let report=json!({"format":"MosaicMind portable document 1","complete":op.issues.is_empty(),"issues":op.issues,"files":op.files.iter().map(|(name,hash,size)|json!({"name":name,"sha256":hash,"size":size})).collect::<Vec<_>>()});write_verified(op,"issues.json",&serde_json::to_vec_pretty(&report).map_err(|_|"问题清单编码失败")?)?;}
        check_files(op,&op.stage)?;Ok::<(),String>(())
    }.await;drop(stage_pins);
    match result{Ok(())=>{op.state="ready".into();Ok(summary(op))},Err(error)=>{op.state="failed".into();Err(error)}}
}
#[cfg(windows)]fn publish_directory(stage:&Path,target:&Path,expected:(u32,u64))->Result<(),String>{
    use std::os::windows::{ffi::OsStrExt,io::AsRawHandle};use windows::Win32::{Foundation::HANDLE,Storage::FileSystem::{SetFileInformationByHandle,FileRenameInfo,FILE_RENAME_INFO}};
    let file=open_owned_directory(stage,expected)?;
    // FileRenameInfo expects the DOS absolute name, rather than canonical \?\ syntax.
    let display=target.to_string_lossy();
    let dos=if let Some(unc)=display.strip_prefix("\\\\?\\UNC\\"){format!("\\\\{unc}")}else{display.strip_prefix("\\\\?\\").unwrap_or(&display).to_owned()};
    let name:Vec<u16>=std::ffi::OsStr::new(&dos).encode_wide().collect();
    let length=(std::mem::offset_of!(FILE_RENAME_INFO,FileName)+(name.len()+1)*2).max(std::mem::size_of::<FILE_RENAME_INFO>());
    // u64 storage preserves the native structure's alignment; flexible FileName is UTF-16.
    let mut storage=vec![0u64;length.div_ceil(8)];let info=storage.as_mut_ptr() as *mut FILE_RENAME_INFO;
    unsafe{(*info).Anonymous.ReplaceIfExists=false;(*info).FileNameLength=(name.len()*2) as u32;
        std::ptr::copy_nonoverlapping(name.as_ptr(),std::ptr::addr_of_mut!((*info).FileName).cast::<u16>(),name.len());
        SetFileInformationByHandle(HANDLE(file.as_raw_handle()),FileRenameInfo,info as _,length as u32)}.map_err(|error|format!("发布失败：名称冲突、目标变化或无权限；未覆盖（系统码 {:08X}）",error.code().0))
}
fn inspect(op:&mut Operation)->Result<Value,String>{
    let _pins=pinned_parent(op)?;
    let target=op.parent.join(&op.name);
    if matches!(op.state.as_str(),"publishing"|"unknown"|"published"|"partial"){
        let result=if op.request["mode"]=="bundle"{check_files(op,&target)}else{
            let entry=op.files.first().ok_or("导出校验收据缺失")?;let file=crate::document_files::open_selected(&validate_file_path(&target)?)?;
            if op.identities.get("document.md")!=Some(&file_identity(&file)?){return Err("发布文件已被替换，结果未确认".into());}drop(file);let bytes=read_bounded(&target,entry.2)?;
            if bytes.len() as u64==entry.2&&digest(&bytes)==entry.1{Ok(())}else{Err("导出字节不匹配".into())}
        };
        if result.is_ok(){op.state=if op.issues.is_empty(){"published"}else{"partial"}.into();return Ok(summary(op));}
        op.state="unknown".into();return Err("发布结果未确认，禁止重新创建或删除；请保留窗口并核实目标".into());
    }Ok(summary(op))
}
#[tauri::command]
pub async fn inspect_document_export(window:tauri::WebviewWindow,id:String,state:tauri::State<'_,Exports>)->Result<Option<Value>,String>{main(&window)?;valid_id(&id)?;let mut ops=state.0.lock().await;ops.get_mut(&id).map(inspect).transpose()}
#[tauri::command]
pub async fn publish_document_export(window:tauri::WebviewWindow,id:String,allow_partial:bool,state:tauri::State<'_,Exports>)->Result<Value,String>{
    main(&window)?;valid_id(&id)?;let mut ops=state.0.lock().await;let op=ops.get_mut(&id).ok_or("导出授权失效")?;
    if matches!(op.state.as_str(),"publishing"|"unknown"|"published"|"partial"){return inspect(op);}
    if op.state!="ready"{return Err("请先准备并校验固定快照".into());}
    if !op.issues.is_empty()&&!allow_partial{return Err("资源不完整，须明确确认部分导出".into());}
    if op.partial.is_some_and(|prior|prior!=allow_partial){return Err("发布重试参数必须与原请求相同".into());}op.partial=Some(allow_partial);
    let _pins=pinned_parent(op)?;check_files(op,&op.stage)?;
    let stage_pins=pinned_stage(op)?;drop(stage_pins);
    let target=op.parent.join(&op.name);if target.symlink_metadata().is_ok(){return Err("名称冲突：目标已存在，拒绝覆盖；本次未发布".into());}
    op.state="publishing".into();
    let result=if op.request["mode"]=="bundle"{publish_directory(&op.stage,&target,op.stage_identity.ok_or("缺少暂存目录归属")?)}else{
        let _stage_pins=pinned_stage(op)?;let source=op.stage.join("document.md");
        let held=crate::document_files::open_selected(&validate_file_path(&source)?)?;
        if op.identities.get("document.md")!=Some(&file_identity(&held)?){return Err("暂存文件被替换，须核实".into());}
        fs::hard_link(&source,&target).map_err(|_|"发布失败：名称占用或无权创建，未覆盖".into())
    };
    if let Err(error)=result{
        // An unexpected missing/replaced stage after a syscall must be reconciled first.
        if pinned_stage(op).is_err(){op.state="unknown".into();return inspect(op);}
        op.state="ready".into();return Err(error);
    }
    if op.request["mode"]=="bundle"{op.stage_owned=false;}
    inspect(op)
}
#[tauri::command]
pub async fn cancel_document_export(window:tauri::WebviewWindow,id:String,state:tauri::State<'_,Exports>)->Result<(),String>{
    main(&window)?;valid_id(&id)?;let mut ops=state.0.lock().await;let Some(op)=ops.get_mut(&id)else{return Ok(());};
    if matches!(op.state.as_str(),"publishing"|"unknown"){inspect(op)?;}
    // Published outputs are never cleanup targets. Raw mode still owns its separate staging link.
    clean(op)?;if !matches!(op.state.as_str(),"published"|"partial"){op.state="cancelled".into();}Ok(())
}
#[tauri::command]
pub async fn release_document_export(window:tauri::WebviewWindow,id:String,state:tauri::State<'_,Exports>)->Result<(),String>{
    main(&window)?;let mut ops=state.0.lock().await;if let Some(op)=ops.get(&id){if op.stage_owned||!matches!(op.state.as_str(),"published"|"partial"|"cancelled"){return Err("须先核实结果并清理未发布暂存".into());}}ops.remove(&id);Ok(())
}

#[cfg(test)]mod tests{
    use super::*;
    #[test]fn windows_names_and_stable_conflicts(){for n in ["CON","aux.txt","COM1.md","COM¹.txt","LPT².md","CON .txt","CONIN$",".MosaicMind-export-owned","x.","x ","../x","x:y","a/b"]{assert!(!safe_name(n),"{n}");}let mut used=HashSet::new();assert_eq!(unique_name("同名.png",&mut used),"同名.png");assert_eq!(unique_name("同名.png",&mut used),"同名 (2).png");assert_eq!(unique_name("A.txt",&mut used),"A.txt");assert_eq!(unique_name("a.txt",&mut used),"a (2).txt");assert!(safe_name(&filename("CON")));assert!(safe_name(&filename(&"🧩".repeat(100))));}
    #[test]fn uri_is_separate_from_filename(){assert_eq!(uri("空 格#🧩(1).png"),"%E7%A9%BA%20%E6%A0%BC%23%F0%9F%A7%A9%281%29.png");}
    #[test]fn raw_request_utf16_positions_and_limits(){let mut r=json!({"id":"00000000-0000-0000-0000-000000000001","noteId":"00000000-0000-0000-0000-000000000002","projectId":null,"source":"🧩\r\n[x](uri)","bom":true,"eol":"crlf","mode":"bundle","targets":[{"start":8,"end":11,"raw":"uri","url":"uri"}]});assert!(validate_request(&r).is_ok());r["targets"][0]["start"]=json!(1);assert!(validate_request(&r).is_err());}
    #[cfg(windows)]#[test]fn pinned_ancestors_reject_junctions_and_renames(){let root=std::env::temp_dir().join(format!("mm-export-pins-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let folder=root.join("dir");fs::create_dir_all(&folder).unwrap();let(_,pins)=pin_directory(&folder).unwrap();assert!(fs::rename(&folder,root.join("moved")).is_err());drop(pins);let link=root.join("link");assert!(std::process::Command::new("cmd").args(["/c","mklink","/J"]).arg(&link).arg(&folder).output().unwrap().status.success());assert!(pin_directory(&link).is_err());fs::remove_dir(link).unwrap();fs::remove_dir_all(root).unwrap();}
    #[cfg(windows)]#[test]fn publish_never_replaces_existing_directory(){let root=std::env::temp_dir().join(format!("mm-export-publish-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let stage=root.join("stage");fs::create_dir(&stage).unwrap();fs::write(stage.join("doc"),b"complete").unwrap();let target=root.join("target");fs::create_dir(&target).unwrap();fs::write(target.join("user"),b"user").unwrap();assert!(publish_directory(&stage,&target,directory_id(&stage)).is_err());assert_eq!(fs::read(target.join("user")).unwrap(),b"user");fs::remove_file(target.join("user")).unwrap();fs::remove_dir(&target).unwrap();publish_directory(&stage,&target,directory_id(&stage)).unwrap();assert_eq!(fs::read(target.join("doc")).unwrap(),b"complete");fs::remove_dir_all(root).unwrap();}
    fn directory_id(path:&Path)->(u32,u64){let(_,pins)=pin_directory(path).unwrap();file_identity(pins.last().unwrap()).unwrap()}
    fn operation(root:&Path)->Operation{let(_,pins)=pin_directory(root).unwrap();Operation{request:json!({"mode":"bundle"}),parent:fs::canonicalize(root).unwrap(),parent_identity:file_identity(pins.last().unwrap()).unwrap(),name:"output".into(),stage:fs::canonicalize(root).unwrap().join("stage"),stage_identity:None,state:"ready".into(),files:vec![],identities:HashMap::new(),issues:vec![],resources:None,partial:None,stage_owned:false}}
    #[cfg(windows)]#[test]fn exact_bytes_hash_cancel_cleanup_and_replaced_file_protection(){
        let root=std::env::temp_dir().join(format!("mm-export-clean-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let mut op=operation(&root);drop(create_stage(&mut op).unwrap());
        let bytes="\u{feff}\u{feff}中文 🧩 e\u{301}  \r\n".as_bytes();write_verified(&mut op,"document.md",bytes).unwrap();check_files(&op,&op.stage).unwrap();
        let file=op.stage.join("document.md");let moved=root.join("original");fs::rename(&file,&moved).unwrap();fs::write(&file,b"user replacement").unwrap();assert!(clean(&mut op).is_err());assert_eq!(fs::read(&file).unwrap(),b"user replacement");
        fs::remove_file(&file).unwrap();fs::rename(moved,&file).unwrap();clean(&mut op).unwrap();assert!(!op.stage.exists());fs::remove_dir_all(root).unwrap();
    }
    #[cfg(windows)]#[test]fn published_raw_link_survives_staging_cleanup_and_reconciliation(){
        let root=std::env::temp_dir().join(format!("mm-export-raw-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let mut op=operation(&root);op.request=json!({"mode":"markdown"});drop(create_stage(&mut op).unwrap());write_verified(&mut op,"document.md",b"original  \r\n").unwrap();
        fs::hard_link(op.stage.join("document.md"),op.parent.join(&op.name)).unwrap();op.state="publishing".into();assert_eq!(inspect(&mut op).unwrap()["state"],"published");clean(&mut op).unwrap();assert_eq!(inspect(&mut op).unwrap()["state"],"published");assert_eq!(fs::read(op.parent.join(&op.name)).unwrap(),b"original  \r\n");fs::remove_dir_all(root).unwrap();
    }
    #[cfg(windows)]#[test]fn missing_or_changed_published_output_stays_unknown_and_is_never_cleaned(){
        let root=std::env::temp_dir().join(format!("mm-export-unknown-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let mut op=operation(&root);drop(create_stage(&mut op).unwrap());write_verified(&mut op,"document.md",b"original").unwrap();publish_directory(&op.stage,&op.parent.join(&op.name),op.stage_identity.unwrap()).unwrap();op.stage_owned=false;op.state="publishing".into();
        fs::write(op.parent.join(&op.name).join("document.md"),b"changed").unwrap();assert!(inspect(&mut op).is_err());assert_eq!(op.state,"unknown");clean(&mut op).unwrap();assert_eq!(fs::read(op.parent.join(&op.name).join("document.md")).unwrap(),b"changed");fs::remove_dir_all(root).unwrap();
    }
    #[cfg(windows)]#[test]fn replaced_empty_stage_and_authorized_parent_are_never_taken_over(){
        let root=std::env::temp_dir().join(format!("mm-export-dir-identity-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let mut op=operation(&root);drop(create_stage(&mut op).unwrap());
        let held=root.join("held");fs::rename(&op.stage,&held).unwrap();fs::create_dir(&op.stage).unwrap();
        assert!(clean(&mut op).is_err());assert!(publish_directory(&op.stage,&op.parent.join(&op.name),op.stage_identity.unwrap()).is_err());assert!(op.stage.exists());
        fs::remove_dir(&op.stage).unwrap();fs::rename(held,&op.stage).unwrap();clean(&mut op).unwrap();
        let moved=root.with_extension("held");fs::rename(&root,&moved).unwrap();fs::create_dir(&root).unwrap();assert!(pinned_parent(&op).is_err());
        fs::remove_dir(root).unwrap();fs::remove_dir_all(moved).unwrap();
    }
    #[cfg(windows)]#[test]fn restaging_the_same_operation_then_publishing_keeps_new_directory_identity(){
        let root=std::env::temp_dir().join(format!("mm-export-restage-{}",std::process::id()));fs::create_dir_all(&root).unwrap();let mut op=operation(&root);
        for _ in 0..3{drop(create_stage(&mut op).unwrap());write_verified(&mut op,"document.md",b"complete  \r\n").unwrap();check_files(&op,&op.stage).unwrap();clean(&mut op).unwrap();}
        drop(create_stage(&mut op).unwrap());write_verified(&mut op,"document.md",b"complete  \r\n").unwrap();check_files(&op,&op.stage).unwrap();
        publish_directory(&op.stage,&op.parent.join(&op.name),op.stage_identity.unwrap()).unwrap();op.stage_owned=false;op.state="publishing".into();assert_eq!(inspect(&mut op).unwrap()["state"],"published");fs::remove_dir_all(root).unwrap();
    }
    #[cfg(windows)]#[test]fn directory_publication_handles_utf16_name_lengths(){
        let root=std::env::temp_dir().join(format!("mm-export-name-length-{}",std::process::id()));fs::create_dir_all(&root).unwrap();
        for count in 0..12{let mut op=operation(&root);op.name=format!("缺失后重试{}🧩", "中".repeat(count));drop(create_stage(&mut op).unwrap());write_verified(&mut op,"document.md",b"body").unwrap();publish_directory(&op.stage,&op.parent.join(&op.name),op.stage_identity.unwrap()).unwrap();}
        fs::remove_dir_all(root).unwrap();
    }
}
