use serde_json::Value;
use std::{io::Read,path::PathBuf};
#[tauri::command]
pub async fn whiteboard_pick_import(app:tauri::AppHandle,window:tauri::WebviewWindow)->Result<Option<Value>,String>{
 if window.label()!="main"{return Err("仅主窗口可导入".into())}
 let fixture=app.config().identifier.starts_with("com.mosaicmind.releasesmoke.whiteboard.");
 tauri::async_runtime::spawn_blocking(move||{
  let paths=if fixture&&std::env::var("MOSAICMIND_BOARD_IMPORT_FIXTURE").is_ok(){vec![PathBuf::from(std::env::var("MOSAICMIND_BOARD_IMPORT_FIXTURE").unwrap())]}else{
   #[cfg(windows)]{crate::document_files::native_pick_files("Drawnix (*.drawnix)\0*.drawnix\0\0","导入图示白板副本\0",1)?}
   #[cfg(not(windows))]{return Err("文件选择暂支持 Windows".into());}
  };
  let Some(path)=paths.first()else{return Ok(None)};
  if paths.len()!=1||!path.extension().is_some_and(|x|x.eq_ignore_ascii_case("drawnix")){return Err("请选择 .drawnix 文件".into())}
  let path=crate::document_files::validate_file_path(path)?;let mut f=crate::document_files::open_selected(&path)?;
  #[cfg(windows)]if crate::document_files::handle_path(&f)?!=path{return Err("选择文件已变化".into())}
  let mut bytes=Vec::new();(&mut f).take(48*1024*1024+1).read_to_end(&mut bytes).map_err(|_|"读取失败")?;
  if bytes.len()>48*1024*1024{return Err("导入超过 48 MiB".into())}
  let exchange:Value=crate::document_backup_format::json_limited(&bytes)?;
  Ok(Some(serde_json::json!({"name":path.file_name().unwrap_or_default().to_string_lossy(),"exchange":exchange})))
 }).await.map_err(|e|e.to_string())?
}
