// Markdown imports authorize native picker or accepted OS-open offers. No path-reading IPC.
use std::{collections::HashMap, fs::{self, File, OpenOptions}, io::{Read, Seek, SeekFrom}, path::{Component, Path, PathBuf}, sync::Mutex};
use serde_json::{json, Value};

const FILE_LIMIT: u64 = 1024 * 1024;
const BATCH_LIMIT: u64 = 8 * FILE_LIMIT;
const COUNT_LIMIT: usize = 32;
#[derive(Default)]
pub struct MarkdownSelections(Mutex<HashMap<String, Grant>>);
struct Grant { path: PathBuf, reserved: u64 }

fn validate_path(path: &Path) -> Result<PathBuf, String> {
    if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("md")) { return Err("策略拒绝：只接受 .md 文件".into()); }
    validate_file_path(path)
}

pub(crate) fn validate_file_path(path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() || path.components().any(|c| matches!(c, Component::ParentDir | Component::CurDir))
        || path.to_string_lossy().contains("..\\") || path.to_string_lossy().contains("../") {
        return Err("读取：请选择绝对路径，不接受目录穿越".into());
    }
    // Reject links/reparse points at every level, including Windows junctions and cloud placeholders.
    let mut current = PathBuf::new();
    for component in path.components() {
        current.push(component);
        if !matches!(component, Component::Normal(_)) { continue; }
        let metadata = fs::symlink_metadata(&current).map_err(|_| "读取：文件不存在或无权访问")?;
        #[cfg(windows)] {
            use std::os::windows::fs::MetadataExt;
            if metadata.file_attributes() & 0x400 != 0 { return Err("策略拒绝：不接受符号链接或 Windows 重解析点".into()); }
        }
        if metadata.file_type().is_symlink() { return Err("策略拒绝：不接受符号链接".into()); }
    }
    let actual = fs::canonicalize(path).map_err(|_| "读取：无法解析所选文件")?;
    if !fs::metadata(&actual).map_err(|_| "读取：无法检查文件")?.is_file() { return Err("策略拒绝：所选项目不是普通文件".into()); }
    Ok(actual)
}

pub(crate) fn open_selected(path: &Path) -> Result<File, String> {
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(windows)] {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(1); // FILE_SHARE_READ only: deny writers/deletion while this handle is read.
    }
    options.open(path).map_err(|_| "读取：文件不存在、无权限或正被其他程序写入".into())
}

#[cfg(windows)]
pub(crate) fn handle_path(file: &File) -> Result<PathBuf, String> {
    use std::os::windows::{io::AsRawHandle, ffi::OsStringExt};
    use windows::Win32::{Foundation::HANDLE, Storage::FileSystem::{GetFinalPathNameByHandleW, GETFINALPATHNAMEBYHANDLE_FLAGS}};
    let mut buffer = vec![0u16; 32768];
    let length = unsafe { GetFinalPathNameByHandleW(HANDLE(file.as_raw_handle()), &mut buffer, GETFINALPATHNAMEBYHANDLE_FLAGS(0)) } as usize;
    if length == 0 || length >= buffer.len() { return Err("读取：无法核实实际文件路径".into()); }
    Ok(std::ffi::OsString::from_wide(&buffer[..length]).into())
}

pub(crate) fn strict_text(bytes: Vec<u8>) -> Result<String, String> {
    String::from_utf8(bytes).map_err(|error| format!("编码：非法 UTF-8，字节偏移 {}；未猜测其他编码", error.utf8_error().valid_up_to()))
}

fn read_authorized(path: &Path, reserved: u64) -> Result<String, String> {
    // Canonical paths stored by this module can have the Windows extended prefix. Recheck all
    // components and then compare the opened handle's actual path; a replaced link cannot redirect it.
    let actual = validate_path(path)?;
    if actual != path { return Err("读取：所选文件路径已变化，请重新选择".into()); }
    let mut file = open_selected(&actual)?;
    #[cfg(windows)] if handle_path(&file)? != actual { return Err("读取：实际文件与选择授权不一致".into()); }
    let before = file.metadata().map_err(|_| "读取：无法检查文件大小")?;
    if !before.is_file() || before.len() > FILE_LIMIT { return Err("策略拒绝：单文件最多 1 MiB".into()); }
    if before.len() > reserved { return Err("读取：文件大小在读取前变化，请重试".into()); }
    let mut bytes = Vec::with_capacity(before.len() as usize);
    file.seek(SeekFrom::Start(0)).map_err(|_| "读取：无法读取文件")?;
    (&mut file).take(FILE_LIMIT + 1).read_to_end(&mut bytes).map_err(|_| "读取：读取失败")?;
    let after = file.metadata().map_err(|_| "读取：无法复核文件")?;
    #[cfg(windows)] if handle_path(&file)? != actual { return Err("读取：文件路径在读取期间变化".into()); }
    if validate_path(path)? != actual { return Err("读取：文件路径在读取期间变化".into()); }
    if bytes.len() as u64 > FILE_LIMIT || before.len() != bytes.len() as u64 || before.len() != after.len() || before.modified().ok() != after.modified().ok() {
        return Err("读取：文件在读取期间变化或超限，请重试".into());
    }
    strict_text(bytes)
}

fn authorize(paths: Vec<PathBuf>, grants: &mut HashMap<String, Grant>) -> Result<Vec<Value>, String> {
    if paths.len() > COUNT_LIMIT { return Err("最多选择 32 个 .md 文件".into()); }
    let batch = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|_| "时钟错误")?.as_nanos();
    let mut result = Vec::new();
    let mut total = 0;
    let mut seen = std::collections::HashSet::new();
    grants.clear();
    for (index, path) in paths.into_iter().enumerate() {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let directory = path.parent().and_then(Path::file_name).unwrap_or_default().to_string_lossy().into_owned();
        let token = format!("{batch:x}-{index:x}");
        let checked = validate_path(&path).and_then(|actual| {
            let size = fs::metadata(&actual).map_err(|_| "读取：无法检查文件大小")?.len();
            if !seen.insert(actual.clone()) { return Ok(None); }
            grants.insert(token.clone(), Grant { path: actual.clone(), reserved: 0 });
            if size > FILE_LIMIT { return Err("策略拒绝：单文件最多 1 MiB".into()); }
            total += size;
            if total > BATCH_LIMIT { return Err("策略拒绝：本批总计最多 8 MiB".into()); }
            Ok(Some((actual, size)))
        });
        match checked {
            Ok(Some((_actual, size))) => {
                grants.get_mut(&token).unwrap().reserved = size;
                result.push(json!({ "token": token, "name": name, "directory": directory, "label": format!("{} · {}", index + 1, name), "size": size }));
            },
            Ok(None) => (),
            Err(error) => result.push(json!({ "token": token, "name": name, "directory": directory, "label": format!("{} · {}", index + 1, name), "size": 0, "error": error })),
        }
    }
    Ok(result)
}

#[cfg(windows)]
fn native_pick() -> Result<Vec<PathBuf>, String> {
    native_pick_files("Markdown (*.md)\0*.md\0\0", "导入 Markdown 文档（单文件 1 MiB，最多 32 个 / 8 MiB）\0", COUNT_LIMIT)
}
#[cfg(windows)]
pub(crate) fn native_pick_files(filter: &str, title: &str, count: usize) -> Result<Vec<PathBuf>, String> {
    use std::os::windows::ffi::OsStringExt;
    use windows::{core::{PCWSTR, PWSTR}, Win32::UI::Controls::Dialogs::{GetOpenFileNameW, CommDlgExtendedError, OPENFILENAMEW, OFN_ALLOWMULTISELECT, OFN_EXPLORER, OFN_FILEMUSTEXIST, OFN_PATHMUSTEXIST, OFN_NOCHANGEDIR}};
    let mut buffer = vec![0u16; 65536]; // fixed bounded selection buffer before allocating file contents
    let filter: Vec<u16> = filter.encode_utf16().collect();
    let title: Vec<u16> = title.encode_utf16().collect();
    let mut dialog = OPENFILENAMEW { lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: PCWSTR(filter.as_ptr()), lpstrFile: PWSTR(buffer.as_mut_ptr()), nMaxFile: buffer.len() as u32,
        lpstrTitle: PCWSTR(title.as_ptr()), Flags: OFN_ALLOWMULTISELECT | OFN_EXPLORER | OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
        ..Default::default() };
    if !unsafe { GetOpenFileNameW(&mut dialog) }.as_bool() {
        return if unsafe { CommDlgExtendedError() }.0 == 0 { Ok(vec![]) } else { Err("原生文件选择失败（选择过多或系统错误）".into()) };
    }
    let parts: Vec<_> = buffer.split(|c| *c == 0).take_while(|s| !s.is_empty()).map(std::ffi::OsString::from_wide).collect();
    if parts.len() == 1 { return Ok(vec![PathBuf::from(&parts[0])]); }
    if parts.len() > count + 1 { return Err(format!("最多选择 {count} 个文件")); }
    Ok(parts.iter().skip(1).map(|name| PathBuf::from(&parts[0]).join(name)).collect())
}
#[cfg(not(windows))]
fn native_pick() -> Result<Vec<PathBuf>, String> { Err("此版本 Markdown 原生选择暂支持 Windows".into()) }

pub(crate) fn authorize_open_offer(path: PathBuf, selections: &MarkdownSelections) -> Result<Vec<Value>, String> {
    let mut grants = selections.0.lock().map_err(|_| "文件选择状态不可用")?;
    if !grants.is_empty() { return Err("请先关闭已有的 Markdown 导入任务".into()); }
    authorize(vec![path], &mut grants)
}

#[tauri::command]
pub async fn select_markdown_files(app: tauri::AppHandle, window: tauri::WebviewWindow, state: tauri::State<'_, MarkdownSelections>) -> Result<Vec<Value>, String> {
    if window.label() != "main" { return Err("仅工作区主窗口可选择文档".into()); }
    // Release smoke may replace ONLY native selection with a bounded fixture manifest. It cannot
    // be activated for the normal app identifier and is never set from Markdown or IPC arguments.
    let isolated = app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t7.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t8.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t9.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261017.t10.") || (app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t11.") || app.config().identifier.starts_with("com.mosaicmind.releasesmoke.markdown20261018.t12."))));
    let paths = tauri::async_runtime::spawn_blocking(move || {
        if isolated {
            if let Ok(manifest) = std::env::var("MOSAICMIND_MARKDOWN_PICK_FIXTURE") {
                let file = File::open(manifest).map_err(|_| "测试选择清单不可读")?;
                if file.metadata().map_err(|_| "清单错误")?.len() > 65536 { return Err("清单过大".into()); }
                let values: Vec<String> = serde_json::from_reader(file).map_err(|_| "清单错误")?;
                return Ok(values.into_iter().map(PathBuf::from).collect());
            }
        }
        native_pick()
    }).await.map_err(|_| "文件选择任务失败")??;
    let mut grants = state.0.lock().map_err(|_| "文件选择状态不可用")?;
    authorize(paths, &mut grants)
}
#[tauri::command]
pub async fn read_selected_markdown(window: tauri::WebviewWindow, token: String, state: tauri::State<'_, MarkdownSelections>) -> Result<String, String> {
    if window.label() != "main" { return Err("仅工作区主窗口可读取文档".into()); }
    if token.len() > 80 { return Err("读取：选择令牌无效".into()); }
    let (path, reserved) = {
        let mut grants = state.0.lock().map_err(|_| "文件选择状态不可用")?;
        let grant = grants.get(&token).ok_or("读取：文件未经原生选择授权或授权已释放")?;
        let size = fs::metadata(&grant.path).map_err(|_| "读取：文件不存在或无权限")?.len();
        if size > FILE_LIMIT { return Err("策略拒绝：单文件最多 1 MiB".into()); }
        let other: u64 = grants.iter().filter(|(key, _)| *key != &token).map(|(_, grant)| grant.reserved).sum();
        if other + size > BATCH_LIMIT { return Err("策略拒绝：本批总计最多 8 MiB，请重新选择较少文件".into()); }
        let grant = grants.get_mut(&token).unwrap(); grant.reserved = size; (grant.path.clone(), size)
    };
    tauri::async_runtime::spawn_blocking(move || read_authorized(&path, reserved)).await.map_err(|_| "文件读取任务失败")?
}
#[tauri::command]
pub fn release_markdown_files(window: tauri::WebviewWindow, state: tauri::State<'_, MarkdownSelections>) -> Result<(), String> {
    if window.label() != "main" { return Err("仅工作区主窗口可释放授权".into()); }
    state.0.lock().map_err(|_| "文件选择状态不可用")?.clear(); Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn temp() -> PathBuf { let p = std::env::temp_dir().join(format!("mosaicmind-md-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos())); fs::create_dir_all(&p).unwrap(); p }
    #[test]
    fn strict_utf8_and_bom_are_not_lossy() {
        for text in ["", "\u{feff}", "\u{feff}\u{feff}中文 🧩 e\u{301}\r\n  \t", "a\nb", "a\r\nb\r\n"] { assert_eq!(strict_text(text.as_bytes().to_vec()).unwrap(), text); }
        for bytes in [vec![0xff], vec![0xc0, 0xaf], vec![0xed, 0xa0, 0x80], vec![0xf0, 0x9f]] { assert!(strict_text(bytes).unwrap_err().contains("字节偏移")); }
    }
    #[test]
    fn selection_types_size_missing_and_read_only() {
        let root = temp(); let p = root.join("中文 🧩.md"); fs::write(&p, "\u{feff}# 保留\r\n  尾随  ").unwrap();
        let bytes = fs::read(&p).unwrap(); let mut grants = HashMap::new();
        let result = authorize(vec![p.clone(), p.clone(), root.join("missing.md"), root.join("wrong.txt")], &mut grants).unwrap();
        assert_eq!(grants.len(), 1); assert_eq!(result.len(), 3);
        assert_eq!(read_authorized(&grants.values().next().unwrap().path, FILE_LIMIT).unwrap().as_bytes(), bytes);
        assert_eq!(fs::read(&p).unwrap(), bytes);
        let huge = root.join("huge.md"); File::create(&huge).unwrap().set_len(FILE_LIMIT + 1).unwrap();
        assert!(authorize(vec![huge], &mut grants).unwrap()[0]["error"].as_str().unwrap().contains("1 MiB"));
        assert!(authorize(vec![p; 33], &mut grants).is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn traversal_and_directories_refused() {
        let root = temp(); let folder = root.join("folder.md"); fs::create_dir(&folder).unwrap();
        assert!(validate_path(&folder).is_err()); assert!(validate_path(&root.join("../secret.md")).is_err()); assert!(validate_path(Path::new("relative.md")).is_err());
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn byte_budget_is_checked_before_reading_and_missing_file_has_no_fallback() {
        let root = temp(); let file = root.join("changed.md"); fs::write(&file, "old").unwrap();
        let actual = fs::canonicalize(&file).unwrap(); fs::write(&file, "longer changed content").unwrap();
        assert!(read_authorized(&actual, 3).unwrap_err().contains("变化"));
        fs::remove_file(&file).unwrap(); assert!(read_authorized(&actual, FILE_LIMIT).is_err());
        let mut paths = Vec::new();
        for i in 0..9 { let p = root.join(format!("{i}.md")); File::create(&p).unwrap().set_len(FILE_LIMIT).unwrap(); paths.push(p); }
        let mut grants = HashMap::new(); let selected = authorize(paths, &mut grants).unwrap();
        assert_eq!(selected.iter().filter(|value| value["error"].is_null()).count(), 8);
        assert_eq!(grants.values().map(|g| g.reserved).sum::<u64>(), BATCH_LIMIT);
        fs::remove_dir_all(root).unwrap();
    }
    #[cfg(windows)]
    #[test]
    fn junctions_and_read_sharing_are_checked() {
        let root = temp(); let target = root.join("actual"); fs::create_dir(&target).unwrap(); let file = target.join("note.md"); fs::write(&file, "body").unwrap();
        // Junction creation needs no symlink privilege. Fixed argv, one shell, no interpolated command.
        let junction = root.join("junction");
        let status = std::process::Command::new("cmd").args(["/c", "mklink", "/J"]).arg(&junction).arg(&target).output().unwrap();
        assert!(status.status.success()); assert!(validate_path(&junction.join("note.md")).is_err());
        let held = open_selected(&file).unwrap(); assert!(OpenOptions::new().write(true).open(&file).is_err());
        assert_eq!(handle_path(&held).unwrap(), fs::canonicalize(&file).unwrap()); drop(held);
        fs::remove_dir(&junction).unwrap(); fs::remove_dir_all(root).unwrap();
    }
}
