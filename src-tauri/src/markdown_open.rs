use crate::document_files::{authorize_open_offer, MarkdownSelections};
use serde::Serialize;
use std::{collections::VecDeque, ffi::OsString, path::{Component, Path, PathBuf, Prefix}, sync::Mutex, time::{Duration, Instant}};
use tauri::{Emitter, Manager};

const MAX_PENDING: usize = 8;
const TTL: Duration = Duration::from_secs(300);

struct Offer { id: u64, queued: Instant, path: PathBuf }
#[derive(Serialize)]
pub struct OfferSummary { id: String, name: String }
#[derive(Default)]
struct Queue { next: u64, pending: VecDeque<Offer> }
#[derive(Default)]
pub struct OpenOffers(Mutex<Queue>);

fn incoming(args: impl IntoIterator<Item = OsString>) -> Option<PathBuf> {
    let mut args = args.into_iter();
    let first = args.next()?;
    let path = PathBuf::from(if first == "--open-markdown" { args.next()? } else { first });
    if args.next().is_some() || !local_markdown(&path) { return None; }
    Some(path)
}
pub(crate) fn local_markdown(path: &Path) -> bool {
    // An activation is an offer, not a read grant. Reject URI/UNC/device/ADS syntax before touching disk.
    let mut components = path.components();
    matches!(components.next(), Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_))) &&
        components.next() == Some(Component::RootDir) &&
        !path.to_string_lossy().split(['\\', '/']).skip(1).any(|part| part == ".." || part == "." || part.contains(':')) &&
        path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("md"))
}
impl Queue {
    fn expire(&mut self) { self.pending.retain(|offer| offer.queued.elapsed() < TTL); }
    fn push(&mut self, path: PathBuf) -> bool {
        self.expire();
        if self.pending.len() >= MAX_PENDING || self.pending.iter().any(|offer| offer.path == path) { return false; }
        self.next += 1;
        self.pending.push_back(Offer { id: self.next, queued: Instant::now(), path });
        true
    }
    fn take(&mut self, id: &str) -> Result<PathBuf, String> {
        self.expire();
        if self.pending.front().is_none_or(|offer| offer.id.to_string() != id) { return Err("文件打开请求已失效，请重新打开文件。".into()); }
        Ok(self.pending.pop_front().unwrap().path)
    }
}
impl OpenOffers {
    pub fn startup() -> Self {
        let mut queue = Queue::default();
        if let Some(path) = incoming(std::env::args_os().skip(1)) { queue.push(path); }
        Self(Mutex::new(queue))
    }
}
#[cfg(windows)]
pub fn forwarded(app: &tauri::AppHandle, args: Vec<String>, _cwd: String) {
    let Some(path) = incoming(args.into_iter().skip(1).map(OsString::from)) else { return; };
    let offers = app.state::<OpenOffers>();
    let added = offers.0.lock().is_ok_and(|mut queue| queue.push(path));
    if added {
        if let Some(window) = app.get_webview_window("main") {
            // No path/content in events, and no renderer modal or editor focus change.
            let _ = window.emit("markdown-open-offers-changed", ());
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }
}
fn main_only(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" { return Err("仅工作区主窗口可处理文件打开请求".into()); }
    Ok(())
}
#[tauri::command]
pub fn markdown_open_offer(window: tauri::WebviewWindow, offers: tauri::State<'_, OpenOffers>) -> Result<Option<OfferSummary>, String> {
    main_only(&window)?;
    let mut queue = offers.0.lock().map_err(|_| "文件打开队列不可用")?;
    queue.expire();
    Ok(queue.pending.front().map(|offer| OfferSummary { id: offer.id.to_string(), name: offer.path.file_name().unwrap_or_default().to_string_lossy().into_owned() }))
}
pub(crate) fn take_open_offer(window: &tauri::WebviewWindow, id: &str) -> Result<PathBuf, String> {
    main_only(window)?;
    window.state::<OpenOffers>().0.lock().map_err(|_| "文件打开队列不可用")?.take(id)
}
#[tauri::command]
pub async fn accept_markdown_open_offer(window: tauri::WebviewWindow, id: String) -> Result<Vec<serde_json::Value>, String> {
    let path = take_open_offer(&window, &id)?;
    tauri::async_runtime::spawn_blocking(move || authorize_open_offer(path, &window.state::<MarkdownSelections>())).await.map_err(|_| "文件预检任务失败")?
}
#[tauri::command]
pub fn dismiss_markdown_open_offer(window: tauri::WebviewWindow, id: String, offers: tauri::State<'_, OpenOffers>) -> Result<(), String> {
    main_only(&window)?;
    offers.0.lock().map_err(|_| "文件打开队列不可用")?.take(&id)?;
    Ok(())
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    #[test]
    fn parses_only_one_local_markdown_activation() {
        let arg = |parts: &[&str]| incoming(parts.iter().map(OsString::from));
        assert_eq!(arg(&["--open-markdown", r"C:\synthetic space\🧩.MD"]), Some(PathBuf::from(r"C:\synthetic space\🧩.MD")));
        for rejected in [r"..\test.md", r"C:\a\..\b.md", r"\\host\share\test.md", r"\\?\C:\test.md", r"C:\a.md:stream.md", "https://example.com/file.md", r"C:\file.png"] {
            assert!(arg(&["--open-markdown", rejected]).is_none(), "{rejected}");
        }
        assert!(arg(&["--mcp-stdio", r"C:\not-an-offer.md"]).is_none());
        assert!(arg(&[r"C:\first.md", r"C:\second.md"]).is_none());
    }
    #[test]
    fn offer_ids_are_fifo_one_shot_bounded_and_expire() {
        let mut queue = Queue::default();
        for i in 0..MAX_PENDING { assert!(queue.push(PathBuf::from(format!("C:\\{i}.md")))); }
        assert!(!queue.push(PathBuf::from(r"C:\overflow.md")));
        assert!(queue.take("2").is_err());
        assert_eq!(queue.take("1").unwrap(), PathBuf::from(r"C:\0.md"));
        assert!(queue.take("1").is_err());
        queue.pending.front_mut().unwrap().queued -= TTL;
        assert!(queue.take("2").is_err());
        assert_eq!(queue.take("3").unwrap(), PathBuf::from(r"C:\2.md"));
    }
}
