use super::{Connections, Directory, FolderBrowser, MAX_GRANTS, Session, identity, project_for, with_scope};
use crate::{external_markdown_disk::{Identity, LockedFile, LIMIT, digest}, note_history::framed, resource_files::valid_id};
use serde::Deserialize;
use serde_json::{Value, json};
use std::path::{Path, PathBuf};
use tauri::{Manager, WebviewWindow};

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct EntryRef { pub(super) token: String, pub(super) root_id: String, entry_id: String }

pub(super) struct FileEntry {
    pub(super) root: String,
    parent: String,
    directory: Directory,
    name: String,
    identity: (Identity, u64),
}

pub(super) struct ReviewedCopy {
    pub(super) entry: EntryRef,
    operation: String,
    folder: Option<String>,
    digest: String,
}

pub(super) fn grant_file(session: &mut Session, root: &str, directory: &Directory, parent: &str, name: &str, excluded: &[PathBuf]) -> Result<String, String> {
    let (_, file) = directory.markdown(name.as_ref(), excluded)?;
    let stamp = (file.identity, file.created);
    if let Some((id, _)) = session.files.iter().find(|(_, entry)| entry.root == root && entry.parent == parent && entry.name == name && entry.identity == stamp) {
        return Ok(id.clone());
    }
    if session.files.len() + session.branches.len() >= MAX_GRANTS { return Err("本次浏览条目过多，请刷新文档库".into()); }
    let id = identity()?;
    session.files.insert(id.clone(), FileEntry { root: root.into(), parent: parent.into(), directory: directory.clone(), name: name.into(), identity: stamp });
    Ok(id)
}

fn reopen(session: &Session, connections: &Connections, excluded: &[PathBuf], reference: &EntryRef) -> Result<(PathBuf, LockedFile), String> {
    let root = connections.directory(session.project.as_deref(), &reference.root_id)?;
    root.check(excluded).map_err(super::error)?;
    let entry = session.files.get(&reference.entry_id).filter(|entry| entry.root == reference.root_id)
        .ok_or("文件条目已失效，请刷新目录")?;
    let (path, file) = entry.directory.markdown(entry.name.as_ref(), excluded)?;
    if (file.identity, file.created) != entry.identity { return Err("磁盘文件已被替换，请刷新目录后重新预检".into()); }
    Ok((path, file))
}

pub(crate) async fn check(window: &WebviewWindow, entry: &EntryRef) -> Result<(), String> {
    valid_id(&entry.root_id)?;
    valid_id(&entry.entry_id)?;
    project_for(window, &entry.token).await.map(drop)
}

pub(crate) fn with_file<T>(window: &WebviewWindow, entry: &EntryRef, use_file: impl FnOnce(PathBuf, LockedFile) -> Result<T, String>) -> Result<T, String> {
    with_scope(window, &entry.token, |session, connections, excluded| {
        let (path, file) = reopen(session, connections, excluded, entry)?;
        use_file(path, file)
    })
}

#[tauri::command]
pub fn library_folder_release(window: WebviewWindow, token: String, operation_id: Option<String>) -> Result<(), String> {
    if !super::enabled(&window) { return Err("本地文件夹浏览暂未开放".into()); }
    valid_id(&token)?;
    let browser = window.state::<FolderBrowser>();
    let mut session = browser.0.lock().map_err(|_| "本地浏览会话不可用")?;
    if session.id == token {
        if let Some(id) = operation_id {
            if session.copy.as_ref().is_some_and(|copy| copy.operation == id) { session.copy = None; }
        } else {
            *session = Session { generation: session.generation.wrapping_add(1), picking: session.picking, ..Session::default() };
        }
    }
    Ok(())
}

fn display_path(path: &Path) -> String { path.to_string_lossy().trim_start_matches(r"\\?\").into() }

#[tauri::command]
pub async fn library_folder_preflight_copy(window: WebviewWindow, entry: EntryRef, operation_id: String, project_id: Option<String>, folder_id: Option<String>) -> Result<Value, String> {
    check(&window, &entry).await?;
    valid_id(&operation_id)?;
    if let Some(folder) = &folder_id {
        valid_id(folder)?;
        let pool = crate::mindmap::pool(window.app_handle(), &window).await?;
        if !sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM folders WHERE id=? AND project_id IS ? AND deleted_at IS NULL)")
            .bind(folder).bind(&project_id).fetch_one(&pool).await.map_err(|_| "无法核对导入目标")? {
            return Err("导入目标文件夹已失效".into());
        }
    }
    tauri::async_runtime::spawn_blocking(move || with_scope(&window, &entry.token, |session, connections, excluded| {
        if session.project != project_id { return Err("导入目标与当前连接项目不一致".into()); }
        let (path, mut file) = reopen(session, connections, excluded, &entry)?;
        let text = crate::document_files::strict_text(file.read()?)?;
        crate::external_markdown_disk::check_text(&text)?;
        let name = path.file_name().and_then(|name| name.to_str()).ok_or("文件名无效")?;
        session.copy = Some(ReviewedCopy { entry: entry.clone(), operation: operation_id, folder: folder_id, digest: digest(text.as_bytes()) });
        Ok(json!({ "name": name, "directory": display_path(path.parent().ok_or("缺少文件夹")?), "text": text }))
    })).await.map_err(|_| "文件预检未完成")?
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ImportRequest { kind: String, id: String, project_id: Option<String>, folder_id: Option<String>, title: String, content: String, text: String }

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Content { format: String, schema_version: u8, source: String, text_format: TextFormat }

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TextFormat { encoding: String, bom: bool, eol: String }

fn verify_snapshot(request: &ImportRequest, reviewed: &ReviewedCopy) -> Result<(), String> {
    let c: Content = serde_json::from_str(&request.content).map_err(|_| "Markdown 正文协议无效")?;
    if c.format != "markdown" || c.schema_version != 1 || c.text_format.encoding != "utf-8" || c.source != request.text
        || c.text_format.eol != if c.source.contains("\r\n") { "crlf" } else { "lf" } {
        return Err("Markdown 正文协议无效".into());
    }
    let bytes = [if c.text_format.bom { "\u{feff}" } else { "" }, &c.source].concat();
    if digest(bytes.as_bytes()) != reviewed.digest { return Err("提交正文与已审阅快照不一致".into()); }
    Ok(())
}

#[tauri::command]
pub async fn library_folder_commit_copy(window: WebviewWindow, token: String, operation_id: String, request: String) -> Result<(), String> {
    project_for(&window, &token).await?;
    valid_id(&operation_id)?;
    if request.len() > LIMIT * 14 { return Err("导入请求过大".into()); }
    let intent: ImportRequest = serde_json::from_str(&request).map_err(|_| "导入请求无效")?;
    if intent.kind != "import" || intent.id != operation_id || intent.title.encode_utf16().count() > 200 {
        return Err("导入请求身份无效".into());
    }
    let pool = crate::mindmap::pool(window.app_handle(), &window).await?;
    // The scope and disk identity stay pinned until the existing note operation commits.
    tauri::async_runtime::spawn_blocking(move || with_scope(&window, &token, |session, connections, excluded| {
        let reviewed = session.copy.as_ref().filter(|copy| copy.operation == operation_id && copy.folder == intent.folder_id)
            .ok_or("导入授权已失效，请重新预检")?;
        if session.project != intent.project_id { return Err("导入项目已变化".into()); }
        verify_snapshot(&intent, reviewed)?;
        let (_path, _file) = reopen(session, connections, excluded, &reviewed.entry)?;
        tauri::async_runtime::block_on(sqlx::query("INSERT INTO note_commit_envelopes(operation_id,request_json,content_hash,snapshot_hash) VALUES(?,?,?,?)")
            .bind(operation_id).bind(&request)
            .bind(framed("mosaicmind.content-json.v1", &[&intent.content]))
            .bind(framed("mosaicmind.snapshot.v1", &[&intent.title, &intent.content])).execute(&pool))
            .map_err(|reason| reason.to_string())?;
        Ok(())
    })).await.map_err(|_| "导入任务未确认，请核对原操作")?
}
