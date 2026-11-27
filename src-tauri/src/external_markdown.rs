use crate::{document_files::{native_pick_files, validate_file_path}, external_markdown_disk::{check_text, journal_root, Baseline, Journal, LockedFile, Pending, Recovery}, markdown_open::{local_markdown, take_open_offer}, resource_files::valid_id};
use serde::Serialize;
use std::{path::PathBuf, sync::Mutex};
use tauri::Manager;
use crate::library_folder_commands::handoff::{self, EntryRef};

#[derive(Default)]
pub struct ExternalMarkdown(Mutex<Option<Session>>);
struct Session {
    id: String,
    path: PathBuf,
    baseline: Baseline,
    original: String,
    draft: String,
    pending: Option<Pending>,
    receipt: Option<(Pending, SaveResult)>,
    confirmed: bool,
    review: Option<(EntryRef, Baseline)>,
}
#[derive(Serialize)]
pub struct OpenResult { path: String, disk: Option<String>, draft: String, conflict: bool, pending_id: Option<String>, pending_source: Option<String>, previous_source: Option<String> }
#[derive(Clone, Serialize)]
pub struct SaveResult { state: &'static str, message: &'static str }
fn result(state: &'static str, message: &'static str) -> SaveResult { SaveResult { state, message } }
fn main_only(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" { return Err("仅工作区主窗口可编辑原文件。".into()); }
    Ok(())
}
fn with_session<T>(window: &tauri::WebviewWindow, id: &str, action: impl FnOnce(&mut Session, Journal) -> Result<T, String>) -> Result<T, String> {
    with_active_session(window, id, |session| {
        let journal = Journal::open(&journal_root(window.app_handle())?, &session.path)?;
        action(session, journal)
    })
}
fn with_active_session<T>(window: &tauri::WebviewWindow, id: &str, action: impl FnOnce(&mut Session) -> Result<T, String>) -> Result<T, String> {
    main_only(window)?;
    let state = window.state::<ExternalMarkdown>();
    let mut guard = state.0.lock().map_err(|_| "外部文件会话不可用。")?;
    let session = guard.as_mut().filter(|entry| entry.id == id).ok_or("外部文件会话已关闭或失效。")?;
    action(session)
}
fn format(text: &str) -> (bool, Option<bool>) {
    (text.starts_with('\u{feff}'), text.contains('\n').then(|| text.contains("\r\n")))
}
impl Session {
    fn record(&self) -> Recovery {
        Recovery { version: 1, baseline: self.baseline.clone(), draft: self.draft.clone(), pending: self.pending.clone(), receipt: self.receipt.as_ref().map(|(intent, _)| intent.clone()) }
    }
    fn save(&mut self, journal: &Journal, id: String, source: String) -> Result<SaveResult, String> {
        if !self.confirmed { return Err("先明确确认编辑原文件。".into()); }
        valid_id(&id)?;
        check_text(&source)?;
        if let Some((prior, response)) = &self.receipt {
            if prior.id == id {
                return if prior.source == source { Ok(response.clone()) } else { Err("不得用原操作 ID 替换保存快照。".into()) };
            }
        }
        if self.pending.as_ref().is_some_and(|pending| pending.id != id || pending.source != source) {
            return Ok(result("unknown", "只允许核实原保存请求，不能以新草稿覆盖。"));
        }
        let (bom, eol) = format(&source);
        let (original_bom, original_eol) = format(&self.original);
        if bom != original_bom || (eol.is_some() && original_eol.is_some() && eol != original_eol) {
            return Err("保存必须保留原文件的 BOM 与换行格式。".into());
        }
        let Ok(mut file) = LockedFile::open(&self.path, true) else {
            return Ok(result(if self.pending.is_some() { "unknown" } else { "blocked" }, "无法锁定原文件。请核对文件位置、权限或占用；草稿保留。"));
        };
        let bytes = match file.read() { Ok(bytes) => bytes, Err(_) => return Ok(result(if self.pending.is_some() { "unknown" } else { "blocked" }, "无法校验原文件，未覆盖。")) };
        let actual = file.baseline(&bytes);
        let already_written = self.pending.is_some() && actual.identity == self.baseline.identity && bytes == source.as_bytes();
        if !already_written && actual != self.baseline {
            return Ok(result(if self.pending.is_some() { "unknown" } else { "conflict" }, "原文件内容或身份已改变，未覆盖；请对比或另存草稿。"));
        }
        let pending = Pending { id, source, before: self.original.clone() };
        if self.pending.is_none() {
            self.draft.clone_from(&pending.source);
            let record = Recovery { pending: Some(pending.clone()), ..self.record() };
            journal.write(&record)?;
            self.pending = Some(pending.clone());
        }
        if (!already_written && file.write(&pending.source).is_err()) || (already_written && file.sync().is_err()) {
            return Ok(result("unknown", "磁盘写入结果未确认。草稿和写入前的原文已保留；不会自动覆盖。"));
        }
        let next = file.baseline(pending.source.as_bytes());
        if journal.write(&Recovery { version: 1, baseline: next.clone(), draft: self.draft.clone(), pending: None, receipt: Some(pending.clone()) }).is_err() {
            return Ok(result("unknown", "原文件已读回，但保存回执未确认，请核实原操作。"));
        }
        self.pending = None;
        self.baseline = next;
        self.original.clone_from(&pending.source);
        let response = result("saved", "已写回并核对原文件。");
        self.receipt = Some((pending, response.clone()));
        Ok(response)
    }
}
#[tauri::command]
pub async fn open_external_markdown(window: tauri::WebviewWindow, id: String, offer_id: Option<String>, entry: Option<EntryRef>) -> Result<Option<OpenResult>, String> {
    main_only(&window)?;
    valid_id(&id)?;
    if let Some(entry) = &entry {
        if offer_id.is_some() { return Err("只能选择一种原文件来源。".into()); }
        handoff::check(&window, entry).await?;
    }
    tauri::async_runtime::spawn_blocking(move || {
        if let Some(entry) = entry {
            return handoff::with_file(&window, &entry, |path, file| prepare_open(&window, id, path, file, Some(entry.clone())).map(Some));
        }
        let path = if let Some(offer_id) = offer_id { take_open_offer(&window, &offer_id)? }
            else { let mut files = native_pick_files("Markdown (*.md)\0*.md\0\0", "选择外部 Markdown 原文件\0", 1)?;
                let Some(path) = files.pop() else { return Ok(None); }; path };
        if !local_markdown(&path) { return Err("只接受本地带盘符的 .md 文件。".into()); }
        let path = validate_file_path(&path)?;
        let app = window.app_handle();
        for root in [app.path().app_data_dir(), app.path().app_local_data_dir(), app.path().app_config_dir()].into_iter().flatten() {
            if std::fs::canonicalize(root).is_ok_and(|directory| path.starts_with(directory)) { return Err("不接受应用受管存储中的文件。".into()); }
        }
        let file = LockedFile::open(&path, false)?;
        prepare_open(&window, id, path, file, None).map(Some)
    }).await.map_err(|_| "打开任务未确认。")?
}

fn prepare_open(window: &tauri::WebviewWindow, id: String, path: PathBuf, mut file: LockedFile, entry: Option<EntryRef>) -> Result<OpenResult, String> {
        let state = window.state::<ExternalMarkdown>();
        let mut guard = state.0.lock().map_err(|_| "外部文件会话不可用。")?;
        if guard.is_some() { return Err("请先关闭当前外部 Markdown 会话。".into()); }
        let journal = Journal::open(&journal_root(window.app_handle())?, &path)?;
        let readable = file.read().ok();
        let actual = readable.as_ref().map(|bytes| file.baseline(bytes));
        let disk = readable.and_then(|bytes| String::from_utf8(bytes).ok()).filter(|text| check_text(text).is_ok());
        let record = journal.read()?;
        let clean_receipt = record.as_ref().and_then(|record| record.receipt.clone());
        let recovered = record.filter(Recovery::needs_recovery);
        let (baseline, draft, pending, receipt) = match recovered { Some(record) => (record.baseline, record.draft, record.pending, record.receipt),
            None => (actual.clone().ok_or("原文件无法读取或超过 1 MiB。")?, disk.clone().ok_or("原文件不是受支持的严格 UTF-8 Markdown。")?, None, clean_receipt) };
        let applied = pending.as_ref().is_some_and(|request| actual.as_ref().is_some_and(|value| baseline.identity == value.identity) && Some(&request.source) == disk.as_ref());
        let conflict = !applied && Some(&baseline) != actual.as_ref();
        let original = pending.as_ref().map(|op| op.before.clone()).or_else(|| disk.clone()).unwrap_or_default();
        let response = OpenResult { path: path.to_string_lossy().trim_start_matches(r"\\?\").into(), disk, draft: draft.clone(), conflict,
            pending_id: pending.as_ref().map(|op| op.id.clone()), pending_source: pending.as_ref().map(|op| op.source.clone()), previous_source: pending.as_ref().map(|op| op.before.clone()) };
        let review = match entry {
            Some(entry) => Some((entry, actual.ok_or("无法核对磁盘原件。")?)),
            None => None,
        };
        *guard = Some(Session { id, path, baseline, original, draft, pending, receipt: receipt.map(|intent| (intent, result("saved", "已写回并核对原文件。"))), confirmed: false, review });
        Ok(response)
}
#[tauri::command]
pub async fn confirm_external_markdown(window: tauri::WebviewWindow, id: String) -> Result<(), String> {
    let review = with_session(&window, &id, |session, _| Ok(session.review.clone()))?;
    if let Some((entry, reviewed)) = review {
        handoff::check(&window, &entry).await?;
        return tauri::async_runtime::spawn_blocking(move || handoff::with_file(&window, &entry, |path, mut file| {
            let bytes = file.read()?;
            if file.baseline(&bytes) != reviewed { return Err("磁盘原件已变化，请取消并重新预检。".into()); }
            with_session(&window, &id, |session, _| {
                if session.path != path { return Err("外部文件会话已变化。".into()); }
                session.confirmed = true;
                session.review = None;
                Ok(())
            })
        })).await.map_err(|_| "确认任务未完成。")?;
    }
    with_session(&window, &id, |session, _| { session.confirmed = true; Ok(()) })
}
#[tauri::command]
pub async fn checkpoint_external_markdown(window: tauri::WebviewWindow, id: String, draft: String) -> Result<(), String> {
    check_text(&draft)?;
    tauri::async_runtime::spawn_blocking(move || with_session(&window, &id, |session, journal| {
        if !session.confirmed { return Err("外部文件尚未确认。".into()); }
        if session.draft == draft && journal.path.exists() { return Ok(()); }
        journal.write(&Recovery { draft: draft.clone(), ..session.record() })?;
        session.draft = draft;
        Ok(())
    })).await.map_err(|_| "恢复草稿结果未确认。")?
}
#[tauri::command]
pub async fn save_external_markdown(window: tauri::WebviewWindow, id: String, operation_id: String, source: String) -> Result<SaveResult, String> {
    tauri::async_runtime::spawn_blocking(move || with_session(&window, &id, |session, journal| session.save(&journal, operation_id, source)))
        .await.map_err(|_| "保存任务未确认；请核实原操作。")?
}
#[tauri::command]
pub fn close_external_markdown(window: tauri::WebviewWindow, id: String, discard: bool) -> Result<(), String> {
    main_only(&window)?;
    let state = window.state::<ExternalMarkdown>();
    let mut guard = state.0.lock().map_err(|_| "外部文件会话不可用。")?;
    let session = guard.as_ref().filter(|entry| entry.id == id).ok_or("外部会话已失效。")?;
    if discard {
        if !session.confirmed { return Err("预检不能删除恢复记录。".into()); }
        if session.pending.is_some() { return Err("未决保存不能丢弃；请保留恢复草稿。".into()); }
        Journal::open(&journal_root(window.app_handle())?, &session.path)?.clear()?;
    }
    *guard = None;
    Ok(())
}

#[tauri::command]
pub async fn compare_external_markdown(window: tauri::WebviewWindow, id: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || with_session(&window, &id, |session, _| {
        if !session.confirmed { return Err("外部文件尚未确认。".into()); }
        let mut file = LockedFile::open(&session.path, false)?;
        let current = String::from_utf8(file.read()?).map_err(|_| "当前磁盘版本不是有效 UTF-8。")?;
        check_text(&current)?;
        Ok(current)
    })).await.map_err(|_| "无法完成对比。")?
}

#[tauri::command]
pub async fn reveal_external_markdown(window: tauri::WebviewWindow, id: String) -> Result<crate::external_markdown_reveal::RevealResult, String> {
    tauri::async_runtime::spawn_blocking(move || with_active_session(&window, &id, |session| {
        if !session.confirmed { return Err("外部文件尚未确认。".into()); }
        let pinned = LockedFile::open(&session.path, false)
            .map_err(|reason| format!("无法确认原文件仍在此位置：{reason}"))?;
        if pinned.identity != session.baseline.identity {
            return Err("无法定位原文件：原路径已被其他文件替换。".into());
        }
        // Keep the file and its parents pinned throughout both shell operations.
        crate::external_markdown_reveal::reveal(&session.path)
    })).await.map_err(|_| "无法完成资源管理器定位，请重试。")?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    #[test]
    fn real_disk_cas_refuses_external_change_and_replays_original_receipt() {
        let dir = std::env::temp_dir().join(format!("external-md-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        fs::create_dir(&dir).unwrap();
        let raw = "\u{feff}# Original\r\nTail  \r\n";
        let target = dir.join("example.md");
        fs::write(&target, raw).unwrap();
        let target = fs::canonicalize(target).unwrap();
        let journal = Journal::open(&dir, &target).unwrap();
        let baseline = { let mut f = LockedFile::open(&target, false).unwrap(); let bytes = f.read().unwrap(); f.baseline(&bytes) };
        let mut session = Session { id: "session".into(), path: target.clone(), baseline, original: raw.into(), draft: raw.into(), pending: None, receipt: None, confirmed: false, review: None };
        let first = "01234567-0123-0123-0123-0123456789ab";
        let next = raw.replace("Original", "Edited");
        assert!(session.save(&journal, first.into(), next.clone()).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), raw);
        session.confirmed = true;
        assert_eq!(session.save(&journal, first.into(), next.clone()).unwrap().state, "saved");
        assert_eq!(session.save(&journal, first.into(), next.clone()).unwrap().state, "saved");
        assert!(session.save(&journal, first.into(), raw.into()).is_err());
        let second = "11234567-0123-0123-0123-0123456789ab";
        let last = next.replace("Edited", "Recovered");
        // Simulate an IPC response loss after bytes reached disk, with its original intent retained.
        session.draft = last.clone();
        session.pending = Some(Pending { id: second.into(), source: last.clone(), before: next.clone() });
        journal.write(&session.record()).unwrap();
        fs::write(&target, &last).unwrap();
        assert_eq!(session.save(&journal, second.into(), last.clone()).unwrap().state, "saved");
        assert_eq!(fs::read_to_string(&target).unwrap(), last);
        fs::write(&target, "External\r\n").unwrap();
        let third = "21234567-0123-0123-0123-0123456789ab";
        let record = journal.read().unwrap().unwrap();
        assert!(!record.needs_recovery(), "a clean receipt is not an unsaved draft");
        assert_eq!(record.receipt.unwrap().id, second);
        assert_eq!(session.save(&journal, third.into(), next).unwrap().state, "conflict");
        assert_eq!(fs::read_to_string(&target).unwrap(), "External\r\n");
        fs::rename(&target, dir.join("old.md")).unwrap();
        fs::write(&target, &last).unwrap();
        assert_eq!(session.save(&journal, third.into(), raw.into()).unwrap().state, "conflict");
        assert_eq!(fs::read_to_string(&target).unwrap(), last);
    }
}
