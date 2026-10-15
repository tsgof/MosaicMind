use std::{fs::{self, OpenOptions}, io::Write, path::PathBuf};
use tauri::Manager;

fn path(app: &tauri::AppHandle, id: &str) -> Result<PathBuf, String> {
    if id.len() != 36 || !id.bytes().enumerate().all(|(i,b)| if [8,13,18,23].contains(&i) { b == b'-' } else { b.is_ascii_hexdigit() }) { return Err("素材 ID 无效".into()); }
    let root = app.path().app_data_dir().map_err(|e| e.to_string())?.join("assets"); fs::create_dir_all(&root).map_err(|e| e.to_string())?; Ok(root.join(format!("{}.part", id)))
}
#[tauri::command]
pub fn read_stored_asset(app: tauri::AppHandle, id: String) -> Result<Vec<u8>, String> {
    let source = path(&app, &id)?.with_extension("bin");
    if fs::metadata(&source).map_err(|e| e.to_string())?.len() > 32 * 1024 * 1024 { return Err("单次分析素材最多 32 MiB".into()); }
    fs::read(source).map_err(|e| e.to_string())
}
#[tauri::command]
pub fn begin_asset_write(app: tauri::AppHandle, id: String) -> Result<(), String> { let _ = OpenOptions::new().create(true).truncate(true).write(true).open(path(&app, &id)?).map_err(|e| e.to_string())?; Ok(()) }
#[tauri::command]
pub fn append_asset_chunk(app: tauri::AppHandle, id: String, chunk: Vec<u8>) -> Result<(), String> { let mut file = OpenOptions::new().append(true).open(path(&app, &id)?).map_err(|e| e.to_string())?; file.write_all(&chunk).map_err(|e| e.to_string()) }
#[tauri::command]
pub fn finish_asset_write(app: tauri::AppHandle, id: String) -> Result<(), String> { let part = path(&app, &id)?; let final_path = part.with_extension("bin"); fs::rename(part, final_path).map_err(|e| e.to_string()) }
#[tauri::command]
pub fn discard_asset_write(app: tauri::AppHandle, id: String) -> Result<(), String> { let _ = fs::remove_file(path(&app, &id)?); Ok(()) }
#[tauri::command]
pub fn open_stored_asset(app: tauri::AppHandle, id: String) -> Result<(), String> { let path = path(&app, &id)?.with_extension("bin"); tauri::WebviewWindowBuilder::new(&app, "asset", tauri::WebviewUrl::App(path.to_string_lossy().to_string().into())).build().map(|_| ()).map_err(|e| e.to_string()) }
