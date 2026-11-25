//! External .md writes use the same locked file handle for comparison and mutation.
//! The recovery journal is private to this appId; it never authorizes a path.
use crate::document_export::{file_identity, pin_directory};
use crate::document_files::{handle_path, validate_file_path};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs::{self, File, OpenOptions}, io::{Read, Seek, SeekFrom, Write}, os::windows::{fs::OpenOptionsExt, io::AsRawHandle}, path::{Path, PathBuf}};
use windows::Win32::{Foundation::HANDLE, Storage::FileSystem::{GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION}};

pub const LIMIT: usize = 1024 * 1024;
pub type Identity = (u32, u64);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Baseline { pub identity: Identity, pub sha256: String }
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pending { pub id: String, pub before: String, pub source: String }
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Recovery { pub version: u8, pub baseline: Baseline, pub draft: String, pub pending: Option<Pending>, #[serde(default)] pub receipt: Option<Pending> }

impl Recovery {
    pub fn needs_recovery(&self) -> bool { self.pending.is_some() || digest(self.draft.as_bytes()) != self.baseline.sha256 }
}

pub fn digest(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }
pub fn check_text(text: &str) -> Result<(), String> {
    if text.len() > LIMIT || text.contains('\0') { return Err("文件超过 1 MiB 或包含 NUL 字符。".into()); }
    let bytes = text.as_bytes();
    let crlf = bytes.windows(2).any(|pair| pair == b"\r\n");
    if bytes.iter().enumerate().any(|(i, b)| (*b == b'\r' && bytes.get(i + 1) != Some(&b'\n')) ||
        (crlf && *b == b'\n' && (i == 0 || bytes[i - 1] != b'\r'))) {
        return Err("仅支持严格 UTF-8 及统一 LF／CRLF 换行。".into());
    }
    Ok(())
}

pub struct LockedFile { file: File, pub identity: Identity, pub created: u64, _pins: Vec<File> }
impl LockedFile {
    pub fn open(path: &Path, write: bool) -> Result<Self, String> {
        let (_, pins) = pin_directory(path.parent().ok_or("缺少文件夹")?)?;
        if validate_file_path(path)? != path { return Err("文件路径已改变。".into()); }
        // Do not share writes OR deletion; no last-check → path-replace race.
        let file = OpenOptions::new().read(true).write(write).share_mode(1)
            .custom_flags(0x00200000).open(path).map_err(|_| "无法锁定原文件：文件已移除、被占用或无权限。")?;
        if handle_path(&file)? != path { return Err("原文件身份已改变。".into()); }
        let mut info = BY_HANDLE_FILE_INFORMATION::default();
        unsafe { GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info) }.map_err(|_| "无法核实原文件身份。")?;
        if info.nNumberOfLinks != 1 || info.dwFileAttributes & 0x450 != 0 {
            return Err("不支持硬链接、设备或重解析点。".into());
        }
        use windows::Win32::Storage::FileSystem::GetVolumeInformationByHandleW;
        let mut name = [0u16; 16];
        unsafe { GetVolumeInformationByHandleW(HANDLE(file.as_raw_handle()), None, None, None, None, Some(&mut name)) }
            .map_err(|_| "无法核实本地文件系统。")?;
        if !name.starts_with(&[78, 84, 70, 83, 0]) { return Err("原文件写回仅支持本地 NTFS。".into()); }
        let identity = file_identity(&file)?;
        let created = ((info.ftCreationTime.dwHighDateTime as u64) << 32) | info.ftCreationTime.dwLowDateTime as u64;
        Ok(Self { file, identity, created, _pins: pins })
    }
    pub fn read(&mut self) -> Result<Vec<u8>, String> {
        self.file.seek(SeekFrom::Start(0)).map_err(|_| "无法定位原文件。")?;
        let mut bytes = Vec::new();
        (&mut self.file).take((LIMIT + 1) as u64).read_to_end(&mut bytes).map_err(|_| "无法读取原文件。")?;
        if bytes.len() > LIMIT { return Err("原文件超过 1 MiB。".into()); }
        Ok(bytes)
    }
    pub fn write(&mut self, text: &str) -> Result<(), String> {
        self.file.seek(SeekFrom::Start(0)).and_then(|_| self.file.write_all(text.as_bytes()))
            .and_then(|_| self.file.set_len(text.len() as u64)).and_then(|_| self.file.sync_all())
            .map_err(|_| "原文件写入或刷新未确认。")?;
        if self.read()? != text.as_bytes() { return Err("原文件读回不一致。".into()); }
        Ok(())
    }
    pub fn sync(&self) -> Result<(), String> { self.file.sync_all().map_err(|_| "无法核实原文件刷新。".into()) }
    pub fn baseline(&self, bytes: &[u8]) -> Baseline { Baseline { identity: self.identity, sha256: digest(bytes) } }
}

pub fn journal_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    use tauri::Manager;
    let root = app.path().app_data_dir().map_err(|_| "私有恢复目录不可用。")?;
    let (_, _pins) = pin_directory(&root)?;
    let path = root.join("external-markdown-v1");
    if !path.exists() { fs::create_dir(&path).map_err(|_| "无法创建外部文件恢复目录。")?; }
    Ok(path)
}

pub struct Journal { pub path: PathBuf, _pins: Vec<File> }
impl Journal {
    pub fn open(root: &Path, target: &Path) -> Result<Self, String> {
        let (root, pins) = pin_directory(root)?;
        use std::os::windows::ffi::OsStrExt;
        let key: Vec<u8> = target.as_os_str().encode_wide().flat_map(u16::to_le_bytes).collect();
        Ok(Self { path: root.join(format!("{}.json", digest(&key))), _pins: pins })
    }
    pub fn read(&self) -> Result<Option<Recovery>, String> {
        if !self.path.exists() { return Ok(None); }
        let actual = validate_file_path(&self.path)?;
        let file = crate::document_files::open_selected(&actual)?;
        if handle_path(&file)? != actual { return Err("恢复记录身份不一致。".into()); }
        let mut bytes = Vec::new();
        file.take((LIMIT * 30 + 4096) as u64).read_to_end(&mut bytes).map_err(|_| "无法读取恢复记录。")?;
        let record: Recovery = serde_json::from_slice(&bytes).map_err(|_| "恢复记录损坏；未写入原文件。")?;
        if record.version != 1 { return Err("恢复记录版本未知；未写入原文件。".into()); }
        check_text(&record.draft)?;
        for pending in [&record.pending, &record.receipt].into_iter().flatten() {
            crate::resource_files::valid_id(&pending.id)?;
            check_text(&pending.before)?; check_text(&pending.source)?;
        }
        Ok(Some(record))
    }
    pub fn write(&self, record: &Recovery) -> Result<(), String> {
        let mut temp = self.path.clone();
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|_| "时钟不可用。")?.as_nanos();
        temp.set_extension(format!("{nanos}.part"));
        let bytes = serde_json::to_vec(record).map_err(|_| "无法编码恢复记录。")?;
        let mut file = OpenOptions::new().write(true).create_new(true).open(&temp).map_err(|_| "无法建立恢复记录。")?;
        file.write_all(&bytes).and_then(|_| file.sync_all()).map_err(|_| "恢复记录未持久化。")?;
        drop(file);
        if self.path.exists() { validate_file_path(&self.path)?; }
        fs::rename(&temp, &self.path).map_err(|_| "恢复记录未发布。")?;
        OpenOptions::new().write(true).open(&self.path).and_then(|file| file.sync_all()).map_err(|_| "恢复记录发布未确认。")?;
        Ok(())
    }
    pub fn clear(&self) -> Result<(), String> {
        if !self.path.exists() { return Ok(()); }
        let path = validate_file_path(&self.path)?;
        let file = crate::document_files::open_selected(&path)?;
        let id = file_identity(&file)?;
        drop(file);
        crate::document_export::remove_owned(&path, id)
    }
}
