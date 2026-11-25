//! Native Windows chooser; the renderer never supplies a filesystem path.
use std::{ffi::OsString, os::windows::ffi::OsStringExt, path::PathBuf};
use windows_62::{
    core::{w, PWSTR},
    Win32::{
        Foundation::{HWND, LPARAM},
        System::Com::{CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED},
        UI::{Shell::{SHBrowseForFolderW, SHGetPathFromIDListEx, BROWSEINFOW, BFFM_INITIALIZED, BIF_EDITBOX, BIF_NONEWFOLDERBUTTON, BIF_NOTRANSLATETARGETS, BIF_RETURNONLYFSDIRS, GPFIDL_DEFAULT}, WindowsAndMessaging::SetWindowTextW},
    },
};

struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) { unsafe { CoUninitialize() }; }
}

pub(crate) fn choose(owner: HWND) -> Result<Option<PathBuf>, String> {
    trace("initializing COM");
    unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.ok().map_err(|_| "无法启动文件夹选择器")?;
    let _apartment = Apartment;
    let mut display = [0u16; 260];
    let info = BROWSEINFOW {
        hwndOwner: owner, pszDisplayName: PWSTR(display.as_mut_ptr()), lpszTitle: w!("选择要连接的本地文件夹"),
        ulFlags: BIF_RETURNONLYFSDIRS | BIF_EDITBOX | BIF_NONEWFOLDERBUTTON | BIF_NOTRANSLATETARGETS,
        lpfn: Some(on_dialog), ..Default::default()
    };
    unsafe {
        trace("showing dialog");
        let selected = SHBrowseForFolderW(&info);
        if selected.is_null() { return Ok(None); }
        trace("dialog accepted");
        let mut path = vec![0u16; 32768];
        let resolved = SHGetPathFromIDListEx(selected, &mut path, GPFIDL_DEFAULT).as_bool();
        CoTaskMemFree(Some(selected.cast()));
        let end = path.iter().position(|unit| *unit == 0).filter(|end| resolved && *end > 0)
            .ok_or("选定项目没有本地目录路径")?;
        Ok(Some(OsString::from_wide(&path[..end]).into()))
    }
}

unsafe extern "system" fn on_dialog(hwnd: HWND, message: u32, _: LPARAM, _: LPARAM) -> i32 {
    if message == BFFM_INITIALIZED {
        trace("dialog initialized");
        let _ = unsafe { SetWindowTextW(hwnd, w!("连接本地文件夹")) };
    }
    0
}

pub(crate) fn trace(stage: &str) {
    if std::env::var_os("MOSAICMIND_LOCAL_FOLDER_ACCEPTANCE").is_some_and(|value| value == "1") {
        eprintln!("[library-folder-picker] {stage}");
    }
}
