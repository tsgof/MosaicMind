//! Local byte transport only. No SQL, business commands, shell or renderer debugging API.
use serde_json::{json, Value};
use std::{collections::{HashMap, HashSet}, sync::{Arc, Mutex, atomic::{AtomicBool, Ordering}}, os::windows::io::AsRawHandle};
use tauri::Emitter;
use tokio::{io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader}, net::windows::named_pipe::ServerOptions, sync::{mpsc, oneshot, Semaphore}};
use windows::{core::PCWSTR, Win32::{Foundation::{HANDLE, HLOCAL, LocalFree}, Security::{Authorization::{ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1}, PSECURITY_DESCRIPTOR, SECURITY_ATTRIBUTES}, System::Pipes::GetNamedPipeClientProcessId}};

const MAX_FRAME: u64 = 1024 * 1024;
const SEND_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);

// Count the final NDJSON frame, including the delimiter. Never log payloads or paths.
fn response_frame(response: &Value) -> Result<Vec<u8>, &'static str> {
    let mut bytes = serde_json::to_vec(response).map_err(|_| "response_serialization")?;
    if bytes.len() + 1 > MAX_FRAME as usize {
        bytes = serde_json::to_vec(&json!({"jsonrpc":"2.0","id":response.get("id").cloned().unwrap_or(Value::Null),
            "error":{"code":-32000,"message":"Response frame limit exceeded; query original operationId or use a smaller read range"}})).map_err(|_| "response_serialization")?;
    }
    if bytes.len() + 1 > MAX_FRAME as usize { return Err("response_frame_limit"); }
    bytes.push(b'\n');
    Ok(bytes)
}
async fn enqueue_response(sender: &mpsc::Sender<Value>, response: Value, alive: &AtomicBool, timeout: std::time::Duration) -> bool {
    match tokio::time::timeout(timeout, sender.send(response)).await {
        Ok(Ok(())) => true,
        _ => { alive.store(false, Ordering::Release); eprintln!("MCP transport closed: response_queue_unavailable"); false }
    }
}
#[derive(Default)]
pub struct ExternalConnections(Mutex<Option<Arc<Control>>>);
impl ExternalConnections {
    // A fresh renderer cannot own the previous renderer's grants or response channels.
    // Domain commits and durable recovery inputs remain untouched.
    pub fn stop(&self) -> Result<(), String> {
        if let Some(control) = self.0.lock().map_err(|_| "unavailable")?.take() {
            control.stopped.store(true, Ordering::Release);
            control.authorized.lock().map_err(|_| "unavailable")?.clear();
            control.pending.lock().map_err(|_| "unavailable")?.clear();
        }
        Ok(())
    }
}
struct Control {
    stopped: AtomicBool,
    authorized: Mutex<HashSet<String>>,
    pending: Mutex<HashMap<String, oneshot::Sender<Value>>>,
}
fn process_identity(pid: u32) -> Value {
    use windows::Win32::{Foundation::{CloseHandle, FILETIME}, System::Threading::{OpenProcess, GetProcessTimes, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_NAME_WIN32}};
    use windows::core::PWSTR;
    let unavailable = json!({"exe":null,"startTime":null,"signature":"unavailable"});
    let Ok(handle) = (unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }) else { return unavailable; };
    let mut path = vec![0u16; 32768]; let mut len = path.len() as u32;
    let mut created = FILETIME::default(); let mut exited = FILETIME::default(); let mut kernel = FILETIME::default(); let mut user = FILETIME::default();
    let result = unsafe {
        let path_ok = QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, PWSTR(path.as_mut_ptr()), &mut len).is_ok();
        let times_ok = GetProcessTimes(handle, &mut created, &mut exited, &mut kernel, &mut user).is_ok();
        let _ = CloseHandle(handle);
        if path_ok && times_ok && exited.dwHighDateTime == 0 && exited.dwLowDateTime == 0 {
            let ticks = ((created.dwHighDateTime as u64) << 32) | created.dwLowDateTime as u64;
            json!({"exe":String::from_utf16_lossy(&path[..len as usize]),"startTime":ticks.saturating_sub(116444736000000000)/10000,"signature":"unavailable"})
        } else { unavailable }
    };
    result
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
    let control = Arc::new(Control { stopped: AtomicBool::new(false), authorized: Mutex::new(HashSet::new()), pending: Mutex::new(HashMap::new()) });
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
                let _ = app.emit_to("main", "external-connection", json!({"kind":"connected","clientId":client_id,"pid":pid,"identity":process_identity(pid)}));
                let (read, mut write) = tokio::io::split(pipe);
                let (responses, mut output) = mpsc::channel::<Value>(16);
                let alive = Arc::new(AtomicBool::new(true));
                let reason = Arc::new(Mutex::new("peer_closed"));
                let writer_reason = reason.clone();
                let writer_alive = alive.clone();
                let writer_control = control.clone();
                let writer = tauri::async_runtime::spawn(async move {
                    loop {
                        if writer_control.stopped.load(Ordering::Acquire) { break; }
                        let response = tokio::select! {
                            v = output.recv() => match v { Some(v) => v, None => break },
                            _ = tokio::time::sleep(std::time::Duration::from_millis(200)) => continue,
                        };
                        let bytes = match response_frame(&response) { Ok(v) => v, Err(code) => { if let Ok(mut reason) = writer_reason.lock() { *reason = code; } eprintln!("MCP transport closed: {code}"); break; } };
                        if !matches!(tokio::time::timeout(SEND_TIMEOUT, write.write_all(&bytes)).await, Ok(Ok(()))) { if let Ok(mut reason) = writer_reason.lock() { *reason = "writer_unavailable"; } eprintln!("MCP transport closed: writer_unavailable"); break; }
                    }
                    writer_alive.store(false, Ordering::Release);
                });
                let mut workers = Vec::new();
                let requests = Arc::new(Semaphore::new(16));
                let owned_pending = Arc::new(Mutex::new(Vec::<String>::new()));
                let connected_at = std::time::Instant::now();
                let mut frame_started = connected_at;
                let mut rate_start = std::time::Instant::now();
                let mut frame_count = 0;

                let mut read = BufReader::new(read);
                let mut frame = Vec::new();
                loop {
                    let authorized = control.authorized.lock().map(|a| a.contains(&client_id)).unwrap_or(false);
                    if !alive.load(Ordering::Acquire) || control.stopped.load(Ordering::Acquire) || (!frame.is_empty() && frame_started.elapsed().as_secs() >= 30) || (!authorized && connected_at.elapsed().as_secs() >= 120) || writer.inner().is_finished() { break; }
                    if frame.is_empty() { frame_started = std::time::Instant::now(); }
                    let mut limited = (&mut read).take(MAX_FRAME + 1 - frame.len() as u64);
                    let size = tokio::select! {
                        result = limited.read_until(b'\n', &mut frame) => result,
                        _ = tokio::time::sleep(std::time::Duration::from_millis(200)) => continue,
                    };
                    let size = match size { Ok(n) if n > 0 && frame.len() as u64 <= MAX_FRAME && frame.last() == Some(&b'\n') => frame.len(), _ => break };
                    let last_frame = std::time::Instant::now();
                    if rate_start.elapsed().as_secs() >= 1 { rate_start = last_frame; frame_count = 0; }
                    frame_count += 1;
                    if frame_count > 64 { break; }
                    let payload: Value = match serde_json::from_slice(&frame[..size]) {
                        Ok(v) => v,
                        Err(_) => { frame.clear(); if responses.try_send(json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}})).is_err() { eprintln!("MCP transport closed: parse_error_queue_full"); break; } continue; }
                    };
                    frame.clear();
                    // Notifications (including cancellation) bypass occupied request slots and never get a reply.
                    if payload.is_object() && payload.get("id").is_none() && payload.get("jsonrpc").and_then(Value::as_str) == Some("2.0") && payload.get("method").is_some_and(Value::is_string) {
                        if app.emit_to("main", "external-request", json!({"clientId":client_id,"requestId":"notification","payload":payload})).is_err() { eprintln!("MCP transport closed: notification_delivery"); break; }
                        continue;
                    }
                    let request_permit = match requests.clone().try_acquire_owned() {
                        Ok(p) => p,
                        Err(_) => { if responses.try_send(json!({"jsonrpc":"2.0","id":payload.get("id"),"error":{"code":-32000,"message":"Request budget exceeded"}})).is_err() { eprintln!("MCP transport closed: response_queue_full"); break; } continue; }
                    };
                    let request_id = identifier();
                    let (send, recv) = oneshot::channel();
                    match control.pending.lock() { Ok(mut pending) => { pending.insert(request_id.clone(), send); }, Err(_) => { eprintln!("MCP transport closed: pending_unavailable"); break; } }
                    if let Ok(mut ids) = owned_pending.lock() { ids.push(request_id.clone()); }
                    if app.emit_to("main", "external-request", json!({"clientId":client_id,"requestId":request_id,"payload":payload})).is_err() { eprintln!("MCP transport closed: request_delivery"); break; }
                    let control = control.clone(); let responses = responses.clone(); let ids = owned_pending.clone(); let alive = alive.clone(); let reason = reason.clone();
                    workers.retain(|worker: &tauri::async_runtime::JoinHandle<()>| !worker.inner().is_finished());
                    workers.push(tauri::async_runtime::spawn(async move {
                        let _permit = request_permit;
                        let response = tokio::time::timeout(std::time::Duration::from_secs(30), recv).await;
                        if let Ok(mut pending) = control.pending.lock() { pending.remove(&request_id); }
                        if let Ok(mut ids) = ids.lock() { ids.retain(|id| id != &request_id); }
                        let response = match response { Ok(Ok(v)) => v, _ => json!({"jsonrpc":"2.0","id":payload.get("id"),"error":{"code":-32000,"message":"Application response unknown; query original operation"}}) };
                        if !response.is_null() && !enqueue_response(&responses, response, &alive, SEND_TIMEOUT).await { if let Ok(mut reason) = reason.lock() { *reason = "response_queue_unavailable"; } }
                    }));
                }
                alive.store(false, Ordering::Release);
                writer.abort();
                for worker in workers { worker.abort(); }
                if let Ok(mut a) = control.authorized.lock() { a.remove(&client_id); }
                if let (Ok(mut pending), Ok(ids)) = (control.pending.lock(), owned_pending.lock()) {
                    for id in ids.iter() { pending.remove(id); }
                }
                let reason = if control.stopped.load(Ordering::Acquire) { "application_stopped" } else { reason.lock().map(|r| *r).unwrap_or("transport_unavailable") };
                let _ = app.emit_to("main", "external-connection", json!({"kind":"disconnected","clientId":client_id,"pid":pid,"reason":reason}));
            });
        }
    });
    let exe = std::env::current_exe().map_err(|_| "exe_unavailable")?;
    Ok(json!({"endpoint":name,"command":exe.to_string_lossy(),"args":["--mcp-stdio",name]}))
}

#[tauri::command]
pub fn external_connections_stop(window: tauri::WebviewWindow, state: tauri::State<'_, ExternalConnections>) -> Result<(), String> {
    main_window(&window)?;
    state.stop()
}
#[tauri::command]
pub fn external_connections_authorize(window: tauri::WebviewWindow, state: tauri::State<'_, ExternalConnections>, client_id: String, authorized: bool) -> Result<(), String> {
    main_window(&window)?;
    let guard = state.0.lock().map_err(|_| "unavailable")?;
    let control = guard.as_ref().ok_or("stopped")?;
    let mut clients = control.authorized.lock().map_err(|_| "unavailable")?;
    if authorized {
        if clients.len() >= 8 && !clients.contains(&client_id) { return Err("connection_budget".into()); }
        clients.insert(client_id);
    } else { clients.remove(&client_id); }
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

async fn forward<R: tokio::io::AsyncBufRead + Unpin, W: tokio::io::AsyncWrite + Unpin>(mut reader: R, mut writer: W, frame_timeout: std::time::Duration, write_timeout: std::time::Duration) -> std::io::Result<()> {
    loop {
        // Idle connections remain valid. Start the partial-frame deadline only after a first byte.
        if reader.fill_buf().await?.is_empty() { return Ok(()); }
        let mut line = Vec::new();
        let n = tokio::time::timeout(frame_timeout, (&mut reader).take(MAX_FRAME + 1).read_until(b'\n', &mut line)).await
            .map_err(|_| std::io::Error::new(std::io::ErrorKind::TimedOut, "partial frame timeout"))??;
        if n as u64 > MAX_FRAME || line.last() != Some(&b'\n') { return Err(std::io::Error::other("frame limit")); }
        tokio::time::timeout(write_timeout, async { writer.write_all(&line).await?; writer.flush().await }).await
            .map_err(|_| std::io::Error::new(std::io::ErrorKind::TimedOut, "output timeout"))??;
    }
}

/// Runs before Tauri initialization. Attaches only; never starts an app or opens a database.
pub fn stdio_bridge(endpoint: &str) -> std::io::Result<()> {
    if !endpoint.strip_prefix(r"\\.\pipe\MosaicMind-").is_some_and(|suffix| !suffix.is_empty() && suffix.len() < 160 && suffix.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')) {
        return Err(std::io::Error::other("invalid endpoint"));
    }
    // A synchronous duplex File/try_clone serialises blocking ReadFile/WriteFile on Windows.
    // Overlapped handles are required for independent stdio -> pipe and pipe -> stdio flow.
    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build()?;
    let result = runtime.block_on(async {
        let client = tokio::net::windows::named_pipe::ClientOptions::new().open(endpoint).map_err(|_| std::io::Error::other("MosaicMind endpoint unavailable: run the selected instance, enable MCP, copy its current configuration, reconnect and authorize in the trusted window"))?;
        let (read, write) = tokio::io::split(client);
        tokio::select! {
            result = forward(BufReader::new(tokio::io::stdin()), write, std::time::Duration::from_secs(30), std::time::Duration::from_secs(5)) => result,
            result = forward(BufReader::new(read), tokio::io::stdout(), std::time::Duration::from_secs(30), std::time::Duration::from_secs(5)) => result,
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

    #[tokio::test]
    async fn bridge_times_partial_frames_after_first_byte_but_allows_idle_and_complete_frames() {
        let (mut host, bridge) = tokio::io::duplex(64);
        let (out, mut received) = tokio::io::duplex(64);
        let task = tokio::spawn(forward(BufReader::new(bridge), out, std::time::Duration::from_millis(100), std::time::Duration::from_millis(100)));
        tokio::time::sleep(std::time::Duration::from_millis(150)).await;
        host.write_all(b"ok\n").await.unwrap();
        let mut bytes = [0; 3]; received.read_exact(&mut bytes).await.unwrap();
        assert_eq!(&bytes, b"ok\n", "idle is not a partial frame");
        host.write_all(b"{").await.unwrap();
        let error = tokio::time::timeout(std::time::Duration::from_secs(2), task).await.unwrap().unwrap().unwrap_err();
        assert_eq!(error.kind(), std::io::ErrorKind::TimedOut);
    }

    #[tokio::test]
    async fn bridge_releases_a_non_reading_output_without_waiting_for_stdin_eof() {
        let (mut host, bridge) = tokio::io::duplex(64);
        let (out, _non_reading_peer) = tokio::io::duplex(1);
        let task = tokio::spawn(forward(BufReader::new(bridge), out, std::time::Duration::from_secs(30), std::time::Duration::from_millis(100)));
        host.write_all(b"larger than output capacity\n").await.unwrap();
        let error = tokio::time::timeout(std::time::Duration::from_secs(2), task).await.unwrap().unwrap().unwrap_err();
        assert_eq!(error.kind(), std::io::ErrorKind::TimedOut);
    }

    #[tokio::test]
    async fn renderer_reset_revokes_grants_and_releases_pending_without_business_replay() {
        let (send, recv) = oneshot::channel();
        let control = Arc::new(Control { stopped: AtomicBool::new(false),
            authorized: Mutex::new(HashSet::from(["old-client".into()])),
            pending: Mutex::new(HashMap::from([("in-flight".into(), send)])) });
        let state = ExternalConnections(Mutex::new(Some(control.clone())));
        state.stop().unwrap();
        assert!(control.stopped.load(Ordering::Acquire));
        assert!(control.authorized.lock().unwrap().is_empty());
        assert!(recv.await.is_err(), "disconnect does not invent a failed domain receipt");
        assert!(state.0.lock().unwrap().is_none());
        state.stop().unwrap();
    }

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
    #[tokio::test]
    async fn saturated_or_closed_response_queue_terminates_with_a_bounded_deadline() {
        let (sender, _receiver) = mpsc::channel(1);
        sender.send(json!({"id":1})).await.unwrap();
        let alive = AtomicBool::new(true);
        assert!(!enqueue_response(&sender,json!({"id":2}),&alive,std::time::Duration::from_millis(10)).await);
        assert!(!alive.load(Ordering::Acquire));
        let (sender, receiver) = mpsc::channel(1); drop(receiver);
        let alive = AtomicBool::new(true);
        assert!(!enqueue_response(&sender,json!({"id":3}),&alive,std::time::Duration::from_millis(10)).await);
        assert!(!alive.load(Ordering::Acquire));
    }
    #[tokio::test]
    async fn a_slow_consumer_preserves_queued_response_order_without_loss() {
        let (sender, mut receiver) = mpsc::channel(1);
        sender.send(json!({"id":1})).await.unwrap();
        let task = tokio::spawn(async move {
            let alive=AtomicBool::new(true);
            assert!(enqueue_response(&sender,json!({"id":2}),&alive,std::time::Duration::from_secs(1)).await);
        });
        tokio::time::sleep(std::time::Duration::from_millis(10)).await;
        assert_eq!(receiver.recv().await.unwrap()["id"],1);
        task.await.unwrap(); assert_eq!(receiver.recv().await.unwrap()["id"],2);
    }
    #[test]
    fn oversized_complete_response_becomes_correlated_protocol_error_and_identity_is_native() {
        let response=json!({"jsonrpc":"2.0","id":"original","result":"x".repeat(MAX_FRAME as usize)});
        let bytes=response_frame(&response).unwrap();
        assert!(bytes.len()<=MAX_FRAME as usize); assert_eq!(bytes.last(),Some(&b'\n'));
        let value:Value=serde_json::from_slice(&bytes).unwrap();
        assert_eq!(value["id"],"original"); assert_eq!(value["error"]["code"],-32000);
        let identity=process_identity(std::process::id());
        assert_eq!(identity["exe"],std::env::current_exe().unwrap().to_string_lossy().as_ref());
        assert!(identity["startTime"].as_u64().unwrap()>0); assert_eq!(identity["signature"],"unavailable");
    }
    #[tokio::test]
    async fn bridge_reports_a_closed_writer_as_transport_failure() {
        let (mut host, bridge)=tokio::io::duplex(64);
        let (writer, reader)=tokio::io::duplex(64); drop(reader);
        host.write_all(b"response\n").await.unwrap();
        assert!(forward(BufReader::new(bridge),writer,std::time::Duration::from_secs(1),std::time::Duration::from_secs(1)).await.is_err());
    }

}
