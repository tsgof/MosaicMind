//! Local-only registry. Its contents are not a project export and never cross IPC.
use crate::{document_export::pin_directory, document_files::{handle_path, open_selected, validate_file_path}, library_folder_disk::{Directory, FolderError}, resource_files::valid_id};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs::{self, File, OpenOptions}, io::{Read, Write}, path::{Path, PathBuf}};
use windows_62::Win32::System::Com::CoCreateGuid;

#[path = "library_folder_picker.rs"]
pub(super) mod picker;

const LIMIT: u64 = 1024 * 1024;
const MAX_CONNECTIONS: usize = 128;
const MAX_PER_PROJECT: usize = 16;

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Connection { id: String, project_id: Option<String>, directory: Directory }

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Registry { version: u8, connections: Vec<Connection> }

#[derive(Debug, PartialEq, Eq)]
pub(super) struct Summary {
    pub id: String,
    pub display_path: String,
    pub availability: Result<(), FolderError>,
}

pub(super) fn identity() -> Result<String, String> {
    Ok(format!("{:?}", unsafe { CoCreateGuid() }.map_err(|_| "无法生成连接身份")?).to_ascii_lowercase())
}

fn scope(project: Option<&str>) -> Result<(), String> {
    project.map(valid_id).transpose().map(|_| ()).map_err(|_| "项目身份无效".into())
}

pub(super) struct Connections {
    path: PathBuf,
    _pins: Vec<File>,
    registry: Registry,
}

impl Connections {
    // The caller owns serialization across reads and writes and supplies the trusted app data root.
    pub(super) fn open(private_root: &Path) -> Result<Self, String> {
        let (root, pins) = pin_directory(private_root)?;
        let path = root.join("library-folder-connections-v1.json");
        let registry = match fs::symlink_metadata(&path) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Registry { version: 1, connections: vec![] },
            Err(_) => return Err("无法访问本地连接记录".into()),
            Ok(_) => {
                let actual = validate_file_path(&path)?;
                let file = open_selected(&actual)?;
                if actual != path || handle_path(&file)? != path { return Err("本地连接记录身份不一致".into()); }
                let mut bytes = Vec::new();
                file.take(LIMIT + 1).read_to_end(&mut bytes).map_err(|_| "无法读取本地连接记录")?;
                if bytes.len() as u64 > LIMIT { return Err("本地连接记录超限".into()); }
                serde_json::from_slice(&bytes).map_err(|_| "本地连接记录损坏")?
            }
        };
        let mut ids = HashSet::new();
        let mut projects = std::collections::HashMap::new();
        if registry.version != 1 || registry.connections.len() > MAX_CONNECTIONS || registry.connections.iter().any(|item| {
            let total = projects.entry(item.project_id.as_deref()).or_insert(0);
            *total += 1;
            *total > MAX_PER_PROJECT || valid_id(&item.id).is_err() || !ids.insert(&item.id) || scope(item.project_id.as_deref()).is_err()
        }) { return Err("本地连接记录版本、身份或容量无效".into()); }
        Ok(Self { path, _pins: pins, registry })
    }

    fn commit(&self) -> Result<(), String> {
        let bytes = serde_json::to_vec(&self.registry).map_err(|_| "本地连接记录无法编码")?;
        if bytes.len() as u64 > LIMIT { return Err("本地连接记录超限".into()); }
        let temp = self.path.with_extension(format!("{}.part", identity()?));
        let mut file = OpenOptions::new().write(true).create_new(true).open(&temp).map_err(|_| "无法暂存本地连接记录")?;
        let prepared = file.write_all(&bytes).and_then(|_| file.sync_all());
        drop(file);
        let result = prepared.and_then(|_| fs::rename(&temp, &self.path));
        if result.is_err() { let _ = fs::remove_file(&temp); return Err("本地连接记录未保存，请重试".into()); }
        Ok(())
    }

    fn summary(item: &Connection, excluded: &[PathBuf]) -> Summary {
        Summary { id: item.id.clone(), display_path: item.directory.path().to_string_lossy().trim_start_matches(r"\\?\").into(), availability: item.directory.check(excluded) }
    }

    pub(super) fn list(&self, project: Option<&str>, excluded: &[PathBuf]) -> Result<Vec<Summary>, String> {
        scope(project)?;
        Ok(self.registry.connections.iter().filter(|item| item.project_id.as_deref() == project)
            .map(|item| Self::summary(item, excluded)).collect())
    }

    pub(super) fn connect_selection(&mut self, project: Option<&str>, excluded: &[PathBuf], pick: impl FnOnce() -> Result<Option<PathBuf>, String>) -> Result<Option<Summary>, String> {
        scope(project)?;
        let Some(path) = pick()? else { return Ok(None); };
        let directory = Directory::connect(&path, excluded).map_err(|e| match e {
            FolderError::Private => "不能连接应用私有目录",
            FolderError::Unavailable | FolderError::Changed => "所选目录不可用，请检查权限或重新选择",
            _ => "请选择固定磁盘上的普通本地目录",
        })?;
        let current = self.registry.connections.iter().filter(|item| item.project_id.as_deref() == project);
        if let Some(item) = current.clone().find(|item| item.directory.same_identity(&directory)) {
            return Ok(Some(Self::summary(item, excluded)));
        }
        if current.count() >= MAX_PER_PROJECT || self.registry.connections.len() >= MAX_CONNECTIONS {
            return Err("本地文件夹连接数超限，请先断开不用的连接".into());
        }
        let id = identity()?;
        valid_id(&id)?;
        self.registry.connections.push(Connection { id, project_id: project.map(str::to_owned), directory });
        if let Err(error) = self.commit() { self.registry.connections.pop(); return Err(error); }
        Ok(self.registry.connections.last().map(|item| Self::summary(item, excluded)))
    }

    pub(super) fn disconnect(&mut self, project: Option<&str>, id: &str) -> Result<bool, String> {
        scope(project)?;
        valid_id(id)?;
        let Some(index) = self.registry.connections.iter().position(|item| item.id == id && item.project_id.as_deref() == project) else { return Ok(false); };
        let old = self.registry.connections.remove(index);
        if let Err(error) = self.commit() { self.registry.connections.insert(index, old); return Err(error); }
        Ok(true)
    }

    pub(super) fn directory(&self, project: Option<&str>, id: &str) -> Result<&Directory, String> {
        self.registry.connections.iter().find(|item| item.id == id && item.project_id.as_deref() == project)
            .map(|item| &item.directory).ok_or_else(|| "此项目下的连接不存在或已断开".into())
    }
}

#[cfg(test)]
#[path = "library_folder_connection_tests.rs"]
mod tests;
