//! Native-only directory identities. No IPC command accepts or emits these paths.
use crate::{document_export::file_identity, document_files::handle_path};
use serde::{Deserialize, Serialize};
use std::{
    ffi::OsStr,
    fs::{self, File, OpenOptions},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Component, Path, PathBuf, Prefix},
};
use windows::{core::PCWSTR, Win32::Storage::FileSystem::{
    GetDriveTypeW, FILE_ATTRIBUTE_DEVICE, FILE_ATTRIBUTE_REPARSE_POINT,
    FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ,
}};

const MAX_DEPTH: usize = 64;
const MAX_SCANNED: usize = 4096;
const FORBIDDEN_ATTRIBUTES: u32 = FILE_ATTRIBUTE_DEVICE.0 | FILE_ATTRIBUTE_REPARSE_POINT.0;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum FolderError { Unsupported, Unavailable, Changed, Private, TooManyEntries }

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Identity { file: (u32, u64), created: u64 }

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Directory { path: PathBuf, ancestry: Vec<Identity> }

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(super) enum EntryKind { Directory, Markdown }

#[derive(Debug, PartialEq, Eq)]
pub(super) struct Entry { pub name: String, pub kind: EntryKind }

fn drive_path(path: &Path) -> Result<u8, FolderError> {
    match path.components().next() {
        Some(Component::Prefix(prefix)) => match prefix.kind() {
            Prefix::Disk(letter) | Prefix::VerbatimDisk(letter) if path.has_root() => Ok(letter),
            _ => Err(FolderError::Unsupported),
        },
        _ => Err(FolderError::Unsupported),
    }
}

fn local_drive(path: &Path) -> Result<(), FolderError> {
    const DRIVE_FIXED: u32 = 3;
    let root = [drive_path(path)? as u16, b':' as u16, b'\\' as u16, 0];
    if unsafe { GetDriveTypeW(PCWSTR(root.as_ptr())) } != DRIVE_FIXED { return Err(FolderError::Unsupported); }
    Ok(())
}

fn safe_name(name: &OsStr) -> bool {
    let Some(text) = name.to_str() else { return false; };
    !text.ends_with(['.', ' ']) && !text.chars().any(|c| c.is_control() || matches!(c, ':' | '/' | '\\'))
        && matches!((Path::new(name).components().next(), Path::new(name).components().count()), (Some(Component::Normal(_)), 1))
}

fn is_within(path: &Path, root: &Path) -> bool {
    let mut parts = path.components();
    root.components().all(|part| parts.next().is_some_and(|candidate| {
        candidate.as_os_str().to_string_lossy().to_lowercase() == part.as_os_str().to_string_lossy().to_lowercase()
    }))
}

fn ensure_public(path: &Path, excluded: &[PathBuf]) -> Result<(), FolderError> {
    if excluded.iter().any(|root| is_within(path, root)) { return Err(FolderError::Private); }
    Ok(())
}

fn pin(path: &Path) -> Result<(Directory, Vec<File>), FolderError> {
    local_drive(path)?;
    let mut current = PathBuf::new();
    let mut pins = Vec::new();
    let mut ancestry = Vec::new();
    for component in path.components() {
        current.push(component);
        match component {
            Component::Prefix(_) => continue,
            Component::RootDir => (),
            Component::Normal(name) if safe_name(name) && pins.len() <= MAX_DEPTH => (),
            _ => return Err(FolderError::Unsupported),
        }
        let file = OpenOptions::new().read(true).share_mode(FILE_SHARE_READ.0)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0 | FILE_FLAG_OPEN_REPARSE_POINT.0)
            .open(&current).map_err(|_| FolderError::Unavailable)?;
        let metadata = file.metadata().map_err(|_| FolderError::Unavailable)?;
        if !metadata.is_dir() || metadata.file_attributes() & FORBIDDEN_ATTRIBUTES != 0 {
            return Err(FolderError::Unsupported);
        }
        ancestry.push(Identity {
            file: file_identity(&file).map_err(|_| FolderError::Unavailable)?,
            created: metadata.creation_time(),
        });
        pins.push(file);
    }
    let handle = pins.last().ok_or(FolderError::Unsupported)?;
    let actual = handle_path(handle).map_err(|_| FolderError::Unavailable)?;
    local_drive(&actual)?;
    if fs::canonicalize(path).map_err(|_| FolderError::Unavailable)? != actual {
        return Err(FolderError::Changed);
    }
    // Reject aliases such as a SUBST drive: they do not pin the same ancestor chain.
    if drive_path(path)? != drive_path(&actual)? || path.components().count() != actual.components().count() {
        return Err(FolderError::Unsupported);
    }
    Ok((Directory { path: actual, ancestry }, pins))
}

impl Directory {
    // The eventual caller must obtain `selected` from the system folder picker, never the renderer.
    pub(super) fn connect(selected: &Path, excluded: &[PathBuf]) -> Result<Self, FolderError> {
        let (directory, _pins) = pin(selected)?;
        ensure_public(&directory.path, excluded)?;
        Ok(directory)
    }

    pub(super) fn path(&self) -> &Path { &self.path }

    pub(super) fn check(&self, excluded: &[PathBuf]) -> Result<(), FolderError> {
        self.reopen(excluded).map(drop)
    }

    pub(super) fn same_identity(&self, other: &Self) -> bool {
        self.ancestry == other.ancestry && is_within(&self.path, &other.path) && is_within(&other.path, &self.path)
    }

    fn reopen(&self, excluded: &[PathBuf]) -> Result<Vec<File>, FolderError> {
        let (actual, pins) = pin(&self.path)?;
        ensure_public(&actual.path, excluded)?;
        if self.path != actual.path || self.ancestry != actual.ancestry { return Err(FolderError::Changed); }
        Ok(pins)
    }

    pub(super) fn list(&self, excluded: &[PathBuf]) -> Result<Vec<Entry>, FolderError> {
        let _pins = self.reopen(excluded)?;
        let mut entries = Vec::new();
        for (index, item) in fs::read_dir(&self.path).map_err(|_| FolderError::Unavailable)?.enumerate() {
            if index == MAX_SCANNED { return Err(FolderError::TooManyEntries); }
            let item = item.map_err(|_| FolderError::Unavailable)?;
            let name = item.file_name();
            if !safe_name(&name) || ensure_public(&item.path(), excluded).is_err() { continue; }
            let metadata = item.metadata().map_err(|_| FolderError::Unavailable)?;
            if metadata.file_attributes() & FORBIDDEN_ATTRIBUTES != 0 { continue; }
            let kind = if metadata.is_dir() { EntryKind::Directory }
                else if metadata.is_file() && Path::new(&name).extension().is_some_and(|ext| ext.eq_ignore_ascii_case("md")) {
                    EntryKind::Markdown
                } else { continue; };
            let name = name.into_string().map_err(|_| FolderError::Unsupported)?;
            entries.push(Entry { name, kind });
        }
        entries.sort_unstable_by(|a, b| a.kind.cmp(&b.kind).then_with(|| a.name.cmp(&b.name)));
        Ok(entries)
    }

    pub(super) fn child(&self, name: &OsStr, excluded: &[PathBuf]) -> Result<Self, FolderError> {
        if !safe_name(name) { return Err(FolderError::Unsupported); }
        let _pins = self.reopen(excluded)?;
        let (child, _child_pins) = pin(&self.path.join(name))?;
        if child.path.parent() != Some(self.path.as_path()) { return Err(FolderError::Changed); }
        ensure_public(&child.path, excluded)?;
        Ok(child)
    }

    pub(super) fn markdown(&self, name: &OsStr, excluded: &[PathBuf]) -> Result<(PathBuf, crate::external_markdown_disk::LockedFile), String> {
        if !safe_name(name) || !Path::new(name).extension().is_some_and(|ext| ext.eq_ignore_ascii_case("md")) {
            return Err("不是受支持的 Markdown 条目".into());
        }
        let _pins = self.reopen(excluded).map_err(super::library_folder_commands::error)?;
        let path = self.path.join(name);
        ensure_public(&path, excluded).map_err(super::library_folder_commands::error)?;
        let file = crate::external_markdown_disk::LockedFile::open(&path, false)?;
        Ok((path, file))
    }
}

#[cfg(test)]
#[path = "library_folder_disk_tests.rs"]
mod tests;
