//! Windows Explorer dispatch for a path pinned by the confirmed external session.
use serde::Serialize;
use std::{os::windows::ffi::OsStrExt, path::Path};
use windows::{
    core::{w, PCWSTR},
    Win32::{
        System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::{
            Shell::{ILCreateFromPathW, ILFree, SHOpenFolderAndSelectItems, ShellExecuteW},
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
};

#[derive(Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RevealResult { Selected, FolderOpened }

fn shell_path(path: &Path) -> Result<Vec<u16>, String> {
    // The shell normalizes trailing dots/spaces in ordinary DOS paths. Do not let
    // that normalization select a different item from the one we just verified.
    if path.components().any(|part| matches!(part, std::path::Component::Normal(name)
        if matches!(name.encode_wide().last(), Some(32 | 46)))) {
        return Err("无法安全地在资源管理器中表示原文件路径。".into());
    }
    let wide: Vec<_> = path.as_os_str().encode_wide().collect();
    // The external-file validator admits only local drive paths; the checked handle uses
    // a verbatim DOS prefix that the Explorer shell namespace does not require.
    let local = wide.strip_prefix(&[92, 92, 63, 92]).unwrap_or(&wide);
    Ok(local.iter().copied().chain(Some(0)).collect())
}

struct ShellApartment;
impl Drop for ShellApartment {
    fn drop(&mut self) { unsafe { CoUninitialize() }; }
}

pub fn reveal(path: &Path) -> Result<RevealResult, String> {
    // Run on the command's blocking worker. S_FALSE still requires CoUninitialize.
    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok() }
        .map_err(|_| "无法初始化资源管理器定位，请重试。")?;
    let _apartment = ShellApartment;
    let file = shell_path(path)?;
    let item = unsafe { ILCreateFromPathW(PCWSTR(file.as_ptr())) };
    if !item.is_null() {
        // A single absolute item PIDL with no child list selects it in its own parent.
        let selected = unsafe { SHOpenFolderAndSelectItems(item, None, 0) };
        unsafe { ILFree(Some(item)) };
        if selected.is_ok() { return Ok(RevealResult::Selected); }
    }
    let folder = shell_path(path.parent().ok_or("无法确认原文件所在文件夹。")?)?;
    let result = unsafe { ShellExecuteW(None, w!("open"), PCWSTR(folder.as_ptr()), None, None, SW_SHOWNORMAL) };
    if result.0 as isize <= 32 { return Err("资源管理器未能定位原文件或打开所在文件夹，请重试。".into()); }
    Ok(RevealResult::FolderOpened)
}
