use crate::{library_folder_connections::{Connections, Summary, identity, picker}, library_folder_disk::{Directory, EntryKind, FolderError}, resource_files::valid_id};
use serde::Serialize;
use std::{collections::HashMap, path::PathBuf, sync::Mutex};
use tauri::{Manager, WebviewWindow};

const PAGE: usize = 40;
const MAX_GRANTS: usize = 8192;

#[path = "library_folder_handoff.rs"]
pub(crate) mod handoff;

#[derive(Default)]
pub struct FolderBrowser(Mutex<Session>);

#[derive(Default)]
struct Session {
    generation: u64,
    id: String,
    project: Option<String>,
    picking: bool,
    branches: HashMap<String, (String, Directory, String)>,
    files: HashMap<String, handoff::FileEntry>,
    copy: Option<handoff::ReviewedCopy>,
}

impl FolderBrowser {
    pub fn invalidate(&self) {
        if let Ok(mut session) = self.0.lock() {
            *session = Session { generation: session.generation.wrapping_add(1), picking: session.picking, ..Session::default() };
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Root { id: String, name: String, display_path: String, error: Option<&'static str> }

#[derive(Serialize)]
pub struct Scope { token: String, roots: Vec<Root> }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Row { id: Option<String>, name: String, kind: &'static str, error: Option<String> }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page { rows: Vec<Row>, next: Option<String> }

pub(super) fn error(kind: FolderError) -> &'static str {
    match kind {
        FolderError::Unsupported => "不支持此目录或链接",
        FolderError::Unavailable => "目录不可用，请检查位置或权限",
        FolderError::Changed => "目录身份已变化，请重新选择",
        FolderError::Private => "此目录属于应用私有存储",
        FolderError::TooManyEntries => "此目录超过单层 4096 个条目的浏览上限",
    }
}

fn root(s: Summary) -> Root {
    let name = s.display_path.trim_end_matches('\\').rsplit('\\').next().unwrap_or(&s.display_path).to_owned();
    Root { id: s.id, name, display_path: s.display_path, error: s.availability.err().map(error) }
}

fn storage(window: &WebviewWindow) -> Result<(PathBuf, Vec<PathBuf>), String> {
    let paths = window.path();
    let home = paths.app_data_dir().map_err(|_| "无法定位本地连接记录")?;
    let mut excluded = vec![];
    for path in [paths.app_data_dir(), paths.app_config_dir(), paths.app_local_data_dir()] {
        let path = path.map_err(|_| "无法核对应用私有目录")?;
        match path.canonicalize() {
            Ok(actual) => excluded.push(actual),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(_) => return Err("无法核对应用私有目录".into()),
        }
    }
    Ok((home, excluded))
}

fn enabled(window: &WebviewWindow) -> bool {
    window.label() == "main"
        && window.config().identifier.strip_prefix("com.mosaicmind.releasesmoke.appearance")
            .is_some_and(|stamp| stamp.len() == 14 && stamp.bytes().all(|byte| byte.is_ascii_digit()))
        && std::env::var_os("MOSAICMIND_LOCAL_FOLDER_ACCEPTANCE").is_some_and(|value| value == "1")
}

async fn check_project(window: &WebviewWindow, project: Option<&str>) -> Result<(), String> {
    if !enabled(window) { return Err("本地文件夹浏览暂未开放".into()); }
    if let Some(project) = project {
        valid_id(project)?;
        let pool = crate::mindmap::pool(window.app_handle(), window).await?;
        if !sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM projects WHERE id=? AND deleted_at IS NULL)")
            .bind(project).fetch_one(&pool).await.map_err(|_| "无法核对项目")? {
            return Err("项目不存在或已停用".into());
        }
    }
    Ok(())
}

fn with_scope<T>(window: &WebviewWindow, token: &str, run: impl FnOnce(&mut Session, &mut Connections, &[PathBuf]) -> Result<T, String>) -> Result<T, String> {
    let browser = window.state::<FolderBrowser>();
    let mut session = browser.0.lock().map_err(|_| "本地浏览会话不可用")?;
    if session.id.is_empty() || session.id != token { return Err("本地浏览会话已变化，请重试".into()); }
    let (home, excluded) = storage(window)?;
    run(&mut session, &mut Connections::open(&home)?, &excluded)
}

async fn project_for(window: &WebviewWindow, token: &str) -> Result<Option<String>, String> {
    valid_id(token)?;
    let project = {
        let browser = window.state::<FolderBrowser>();
        let session = browser.0.lock().map_err(|_| "本地浏览会话不可用")?;
        if session.id != token { return Err("本地浏览会话已变化，请重试".into()); }
        session.project.clone()
    };
    check_project(window, project.as_deref()).await?;
    Ok(project)
}

#[tauri::command]
pub async fn library_folder_scope(window: WebviewWindow, project_id: Option<String>) -> Result<Option<Scope>, String> {
    if !enabled(&window) { return Ok(None); }
    let generation = {
        let browser = window.state::<FolderBrowser>();
        let mut session = browser.0.lock().map_err(|_| "本地浏览会话不可用")?;
        *session = Session { generation: session.generation.wrapping_add(1), picking: session.picking, ..Session::default() };
        session.generation
    };
    check_project(&window, project_id.as_deref()).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let browser = window.state::<FolderBrowser>();
        let mut session = browser.0.lock().map_err(|_| "本地浏览会话不可用")?;
        if session.generation != generation { return Err("本地浏览会话已变化，请重试".into()); }
        let token = identity()?;
        let (home, excluded) = storage(&window)?;
        let roots = Connections::open(&home)?.list(project_id.as_deref(), &excluded)?.into_iter().map(root).collect();
        session.id = token.clone();
        session.project = project_id;
        Ok(Some(Scope { token, roots }))
    }).await.map_err(|_| "无法读取本地连接")?
}

#[tauri::command]
pub async fn library_folder_connect(window: WebviewWindow, token: String) -> Result<Option<Root>, String> {
    project_for(&window, &token).await?;
    let hwnd = window.hwnd().map_err(|_| "无法取得主窗口")?.0 as usize;
    picker::trace("main window handle obtained");
    with_scope(&window, &token, |session, _, _| {
        if session.picking { return Err("已打开文件夹选择器".into()); }
        session.picking = true;
        Ok(())
    })?;
    let selected = tauri::async_runtime::spawn_blocking(move || picker::choose(windows_62::Win32::Foundation::HWND(hwnd as _)))
        .await.map_err(|_| "文件夹选择未完成".to_owned()).and_then(|result| result);
    {
        let browser = window.state::<FolderBrowser>();
        browser.0.lock().map_err(|_| "本地浏览会话不可用")?.picking = false;
    }
    let Some(selected) = selected? else { return Ok(None); };
    project_for(&window, &token).await?;
    tauri::async_runtime::spawn_blocking(move || with_scope(&window, &token, |session, connections, excluded| {
        Ok(connections.connect_selection(session.project.as_deref(), excluded, || Ok(Some(selected)))?.map(root))
    })).await.map_err(|_| "无法保存本地连接")?
}

#[tauri::command]
pub async fn library_folder_disconnect(window: WebviewWindow, token: String, root_id: String) -> Result<bool, String> {
    project_for(&window, &token).await?;
    tauri::async_runtime::spawn_blocking(move || with_scope(&window, &token, |session, connections, _| {
        let removed = connections.disconnect(session.project.as_deref(), &root_id)?;
        if removed {
            session.branches.retain(|_, (owner, _, _)| owner != &root_id);
            session.files.retain(|_, entry| entry.root != root_id);
            if session.copy.as_ref().is_some_and(|copy| copy.entry.root_id == root_id) { session.copy = None; }
        }
        Ok(removed)
    })).await.map_err(|_| "无法断开本地连接")?
}

#[tauri::command]
pub async fn library_folder_page(window: WebviewWindow, token: String, root_id: String, branch: Option<String>, after: Option<String>) -> Result<Page, String> {
    project_for(&window, &token).await?;
    tauri::async_runtime::spawn_blocking(move || with_scope(&window, &token, |session, connections, excluded| {
        let root = connections.directory(session.project.as_deref(), &root_id)?;
        let directory = match &branch {
            None => root,
            Some(id) => &session.branches.get(id).filter(|(owner, _, _)| owner == &root_id)
                .ok_or("分支已失效，请刷新本地文件夹")?.1,
        };
        let directory = directory.clone();
        let parent = branch.as_deref().unwrap_or(&root_id);
        let all = directory.list(excluded).map_err(error)?;
        let start = match after {
            None => 0,
            Some(key) => all.iter().position(|entry| cursor(entry.kind, &entry.name) == key)
                .map(|index| index + 1).ok_or("目录内容已变化，请刷新此分支")?,
        };
        let next = (all.len() > start + PAGE).then(|| cursor(all[start + PAGE - 1].kind, &all[start + PAGE - 1].name));
        let mut rows = Vec::new();
        for entry in all.into_iter().skip(start).take(PAGE) {
            let (id, problem) = if entry.kind == EntryKind::Directory {
                match directory.child(entry.name.as_ref(), excluded) {
                    Ok(child) => {
                        let found = session.branches.iter().find(|(_, (owner, before, from))|
                            owner == &root_id && from == parent && before.same_identity(&child)).map(|(id, _)| id.clone());
                        let id = if let Some(id) = found { id } else {
                            if session.branches.len() >= MAX_GRANTS { return Err("本次浏览分支过多，请刷新文档库".into()); }
                            let id = identity()?;
                            session.branches.insert(id.clone(), (root_id.clone(), child, parent.to_owned()));
                            id
                        };
                        (Some(id), None)
                    }
                    Err(kind) => (None, Some(error(kind).into())),
                }
            } else {
                match handoff::grant_file(session, &root_id, &directory, parent, &entry.name, excluded) {
                    Ok(id) => (Some(id), None),
                    Err(message) => (None, Some(message)),
                }
            };
            rows.push(Row { id, name: entry.name, kind: if entry.kind == EntryKind::Directory { "directory" } else { "markdown" }, error: problem });
        }
        Ok(Page { rows, next })
    })).await.map_err(|_| "无法读取目录分支")?
}

fn cursor(kind: EntryKind, name: &str) -> String {
    format!("{}:{name}", if kind == EntryKind::Directory { 'd' } else { 'm' })
}
