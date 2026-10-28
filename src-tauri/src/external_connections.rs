//! Local byte transport only. No SQL, business commands, shell or renderer debugging API.
use serde_json::{json, Value};
use std::{collections::HashMap, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, os::windows::io::AsRawHandle};
use tauri::Emitter;
use tokio::{io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader}, net::windows::named_pipe::ServerOptions, sync::{oneshot, Semaphore}};
use windows::{core::PCWSTR, Win32::{Foundation::{HANDLE, HLOCAL, LocalFree}, Security::{Authorization::{ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1}, PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES}, System::Pipes::GetNamedPipeClientProcessId}};

const MAX_FRAME: u64 = 1024 * 1024;
#[derive(Default)]
pub struct ExternalConnections(Mutex<Option<Arc<Control>>>);
struct Control {
    stopped: AtomicBool,
    pending: Mutex<HashMap<String, oneshot::Sender<Value>>>,
}
fn identifier() -> String {
    // Process-scoped correlation identifiers, not secrets or authority-bearing tokens.
    use std::sync::atomic::AtomicU64;
    static NEXT: AtomicU64 = AtomicU64::new(1);
    format!("{}-{}-{}", std::process::id(), std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos(), NEXT.fetch_add(1, Ordering::Relaxed))
}
fn create_pipe(name: &str, first: bool) -> std::io::Result<tokio::net::windows::named_pipe::NamedPipeServer> {
    // Protected ACL: SYSTEM + owner only. Remote clients are independently rejected by PIPE_REJECT_REMOTE_CLIENTS.
    let sddl: Vec<u16> = "D:P(A;;GA;;;SY)(A;;GA;;;OW)\0".encode_utf16().collect();
    let mut descriptor = PSECURITY_DESCRIPTOR::default();
    unsafe { ConvertStringSecurityDescriptorToSecurityDescriptorW(PCWSTR(sddl.as_ptr()), SDDL_REVISION_1, &mut descriptor, None) }
        .map_err(std::io::Error::other)?;
    let attrs = SECURITY_ATTRIBUTES { nLength: std::mem::size_of::<SECURITY_ATTRIBUTES>() as u32, lpSecurityDescriptor: descriptor.0, bInheritHandle: false.into() };
    let result = unsafe { ServerOptions::new().first_pipe_instance(first).reject_remote_clients(true).create_with_security_attributes_raw(name, &attrs as *const _ as *mut _) };
    unsafe { let _ = LocalFree(Some(HLOCAL(descriptor.0))); }
    result
}
fn main_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "main" { return Err("permission_denied".into()); }
    Ok(())
}

#[tauri::command]
pub async fn external_connections_start(app: tauri::AppHandle, window: tauri::WebviewWindow, state: tauri::State<'_, ExternalConnections>) -> Result<Value, String> {
    main_window(&window)?;
    let mut guard = state.0.lock().map_err(|_| "unavailable")?;
    if guard.is_some() { return Err("already_started".into()); }
    let name = format!(r"\\.\pipe\MosaicMind-{}", identifier());
    let pipe = create_pipe(&name, true).map_err(|_| "ipc_unavailable")?;
    let control = Arc::new(Control { stopped: AtomicBool::new(false), pending: Mutex::new(HashMap::new()) });
    *guard = Some(control.clone());
    let endpoint = name.clone();
    tauri::async_runtime::spawn(async move {
        let slots = Arc::new(Semaphore::new(8));
        let mut listener = pipe;
        loop {
            if control.stopped.load(Ordering::Acquire) { break; }
            let connected = tokio::select! {
                result = listener.connect() => result.is_ok(),
                _ = tokio::time::sleep(std::time::Duration::from_millis(200)) => continue,
            };
            if !connected { break; }
            let next = match create_pipe(&endpoint, false) { Ok(next) => next, Err(_) => break };
            let pipe = std::mem::replace(&mut listener, next);
            let permit = match slots.clone().try_acquire_owned() { Ok(p) => p, Err(_) => continue };
            let app = app.clone(); let control = control.clone();
            tauri::async_runtime::spawn(async move {
                let _permit = permit;
                let client_id = identifier();
                let mut pid = 0u32;
                if unsafe { GetNamedPipeClientProcessId(HANDLE(pipe.as_raw_handle()), &mut pid) }.is_err() { return; }
                let _ = app.emit_to("main", "external-connection", json!({"kind":"connected","clientId":client_id,"pid":pid}));
                let (read, mut write) = tokio::io::split(pipe);
                let mut read = BufReader::new(read);
                let mut frame = Vec::new();
                loop {
                    if control.stopped.load(Ordering::Acquire) { break; }
                    let mut limited = (&mut read).take(MAX_FRAME + 1 - frame.len() as u64);
                    let size = tokio::select! {
                        result = limited.read_until(b'\n', &mut frame) => result,
                        _ = tokio::time::sleep(std::time::Duration::from_millis(200)) => continue,
                    };
                    let size = match size { Ok(n) if n > 0 && frame.len() as u64 <= MAX_FRAME && frame.last() == Some(&b'\n') => frame.len(), _ => break };
                    let payload: Value = match serde_json::from_slice(&frame[..size]) {
                        Ok(v) => v,
                        Err(_) => { frame.clear(); let _ = write.write_all(b"{\"jsonrpc\":\"2.0\",\"id\":null,\"error\":{\"code\":-32700,\"message\":\"Parse error\"}}\n").await; continue; }
                    };
                    frame.clear();
                    let request_id = identifier();
                    let (send, recv) = oneshot::channel();
                    if let Ok(mut pending) = control.pending.lock() { pending.insert(request_id.clone(), send); }
                    if app.emit_to("main", "external-request", json!({"clientId":client_id,"requestId":request_id,"payload":payload})).is_err() { break; }
                    let response = tokio::time::timeout(std::time::Duration::from_secs(30), recv).await;
                    if let Ok(mut pending) = control.pending.lock() { pending.remove(&request_id); }
                    let response = match response { Ok(Ok(v)) => v, _ if payload.get("id").is_none() => Value::Null, _ => json!({"jsonrpc":"2.0","id":payload.get("id").cloned().unwrap_or(Value::Null),"error":{"code":-32000,"message":"Application response unknown; query original operation"}}) };
                    if !response.is_null() {
                        let mut bytes = match serde_json::to_vec(&response) { Ok(v) if v.len() < MAX_FRAME as usize => v, _ => break };
                        bytes.push(b'\n');
                        if write.write_all(&bytes).await.is_err() { break; }
                    }
                }
                let _ = app.emit_to("main", "external-connection", json!({"kind":"disconnected","clientId":client_id,"pid":pid}));
            });
        }
    });
    let exe = std::env::current_exe().map_err(|_| "exe_unavailable")?;
    Ok(json!({"endpoint":name,"command":exe.to_string_lossy(),"args":["--mcp-stdio",name]}))
}

#[tauri::command]
pub fn external_connections_stop(window: tauri::WebviewWindow, state: tauri::State<'_, ExternalConnections>) -> Result<(), String> {
    main_window(&window)?;
    if let Some(control) = state.0.lock().map_err(|_| "unavailable")?.take() {
        control.stopped.store(true, Ordering::Release);
        control.pending.lock().map_err(|_| "unavailable")?.clear();
    }
    Ok(())
}
#[tauri::command]
pub fn external_connections_reply(window: tauri::WebviewWindow, state: tauri::State<'_, ExternalConnections>, request_id: String, payload: Value) -> Result<(), String> {
    main_window(&window)?;
    let state = state.0.lock().map_err(|_| "unavailable")?;
    let control = state.as_ref().ok_or("stopped")?;
    let sender = control.pending.lock().map_err(|_| "unavailable")?.remove(&request_id).ok_or("expired_request")?;
    sender.send(payload).map_err(|_| "connection_closed".into())
}

/// Runs before Tauri initialization. Attaches only; never starts an app or opens a database.
pub fn stdio_bridge(endpoint: &str) -> std::io::Result<()> {
    if !endpoint.strip_prefix(r"\\.\pipe\MosaicMind-").is_some_and(|suffix| !suffix.is_empty() && suffix.len() < 160 && suffix.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')) {
        return Err(std::io::Error::other("invalid endpoint"));
    }
    async fn forward<R: tokio::io::AsyncBufRead + Unpin, W: tokio::io::AsyncWrite + Unpin>(mut reader: R, mut writer: W) -> std::io::Result<()> {
        loop {
            let mut line = Vec::new();
            let n = (&mut reader).take(MAX_FRAME + 1).read_until(b'\n', &mut line).await?;
            if n == 0 { return Ok(()); }
            if n as u64 > MAX_FRAME || line.last() != Some(&b'\n') { return Err(std::io::Error::other("frame limit")); }
            writer.write_all(&line).await?;
            writer.flush().await?;
        }
    }
    // A synchronous duplex File/try_clone serialises blocking ReadFile/WriteFile on Windows.
    // Overlapped handles are required for independent stdio -> pipe and pipe -> stdio flow.
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
    let result = runtime.block_on(async {
        let client = tokio::net::windows::named_pipe::ClientOptions::new().open(endpoint)?;
        let (read, write) = tokio::io::split(client);
        tokio::select! {
            result = forward(BufReader::new(tokio::io::stdin()), write) => result,
            result = forward(BufReader::new(read), tokio::io::stdout()) => result,
        }
    });
    // stdin uses a blocking read internally. Closing the bridge must not wait for a host that
    // keeps stdin open after application exit, nor request application shutdown.
    runtime.shutdown_background();
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bridge_rejects_non_pipe_and_path_escape_without_initializing_tauri_or_sql() {
        for name in ["", "mosaicmind.db", r"\\server\share", r"\\.\pipe\OtherApp", r"\\.\pipe\MosaicMind-a\b"] {
            assert!(stdio_bridge(name).is_err());
        }
    }

    #[tokio::test]
    async fn owner_can_connect_and_duplex_bytes_are_independent() {
        let name = format!(r"\\.\pipe\MosaicMind-test-{}", identifier());
        let mut server = create_pipe(&name, true).unwrap();
        assert!(create_pipe(&name, true).is_err(), "an instance cannot replace an existing listener");
        let mut client = tokio::net::windows::named_pipe::ClientOptions::new().open(&name).unwrap();
        server.connect().await.unwrap();
        client.write_all(b"one\n").await.unwrap();
        let mut bytes = [0u8; 4]; server.read_exact(&mut bytes).await.unwrap();
        assert_eq!(&bytes, b"one\n");
        server.write_all(b"two\n").await.unwrap();
        client.read_exact(&mut bytes).await.unwrap(); assert_eq!(&bytes, b"two\n");
    }
}
