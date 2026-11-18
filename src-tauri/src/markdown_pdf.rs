use std::{sync::Mutex, time::Duration};
use tauri::{ipc::Response, WebviewWindow};
use tokio::sync::oneshot;

struct ActivePrint {
    id: String,
    stop: Option<oneshot::Sender<()>>,
}

#[derive(Default)]
pub struct PdfPrint(Mutex<Option<ActivePrint>>);

struct PrintSlot<'a>(&'a PdfPrint);
impl Drop for PrintSlot<'_> {
    fn drop(&mut self) {
        if let Ok(mut active) = self.0 .0.lock() {
            *active = None;
        }
    }
}

#[tauri::command]
pub fn cancel_markdown_pdf(
    window: WebviewWindow,
    id: String,
    state: tauri::State<'_, PdfPrint>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("仅允许从工作台取消 PDF 导出。".into());
    }
    let mut active = state.0.lock().map_err(|_| "PDF 任务不可用。")?;
    if let Some(stop) = active
        .as_mut()
        .filter(|task| task.id == id)
        .and_then(|task| task.stop.take())
    {
        let _ = stop.send(());
    }
    Ok(())
}

#[tauri::command]
pub async fn render_markdown_pdf(
    window: WebviewWindow,
    id: String,
    html: String,
    state: tauri::State<'_, PdfPrint>,
) -> Result<Response, String> {
    if window.label() != "main" {
        return Err("仅允许从工作台生成 PDF。".into());
    }
    crate::resource_files::valid_id(&id)?;
    if html.is_empty() || html.len() > 16 * 1024 * 1024 {
        return Err("PDF 排版内容为空或超过 16 MiB。".into());
    }
    let (stop, cancelled) = oneshot::channel();
    {
        let mut active = state.0.lock().map_err(|_| "PDF 任务不可用。")?;
        if active.is_some() {
            return Err("已有 PDF 正在生成。".into());
        }
        *active = Some(ActivePrint {
            id: id.clone(),
            stop: Some(stop),
        });
    }
    let _slot = PrintSlot(&state);
    tokio::select! {
        _ = cancelled => Err("PDF 生成已取消。".into()),
        result = tokio::time::timeout(Duration::from_secs(75), platform::print(&window, &id, html)) => {
            result.map_err(|_| "PDF 生成超时，未发布文件。")?.map(Response::new)
        }
    }
}

#[cfg(windows)]
mod platform {
    use super::*;
    use webview2_com::{
        CoTaskMemPWSTR, ExecuteScriptCompletedHandler,
        Microsoft::Web::WebView2::Win32::{
            ICoreWebView2, ICoreWebView2Environment6, ICoreWebView2_16,
        },
        PrintToPdfStreamCompletedHandler,
    };
    use windows_62::core::Interface;

    // The view has no capabilities, app URL, or renderer-supplied script. CSP is
    // installed before the supplied markup, even if the caller bypasses the serializer.
    const PREFIX: &str = concat!("<!doctype html><html lang=zh-CN><head><meta charset=utf-8 data-mm-print>",
        "<meta http-equiv=Content-Security-Policy content=\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">");
    const READY: &str = "(() => !!document.querySelector('meta[data-mm-print]') && document.readyState === 'complete' && document.fonts.status === 'loaded' && [...document.images].every(img => img.complete))()";
    struct PrintView(WebviewWindow);
    impl Drop for PrintView {
        fn drop(&mut self) {
            let _ = self.0.destroy();
        }
    }

    pub async fn print(owner: &WebviewWindow, id: &str, html: String) -> Result<Vec<u8>, String> {
        use tauri::{webview::NewWindowResponse, Manager, WebviewUrl, WebviewWindowBuilder};
        let blank = "about:blank"
            .parse()
            .map_err(|_| "PDF 空白页面地址无效。")?;
        let view = PrintView(
            WebviewWindowBuilder::new(
                owner.app_handle(),
                format!("markdown-pdf-{id}"),
                WebviewUrl::External(blank),
            )
            .visible(false)
            .focused(false)
            .devtools(false)
            .incognito(true)
            .inner_size(794.0, 1123.0)
            .on_navigation(|url| url.as_str() == "about:blank")
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .build()
            .map_err(|e| format!("无法创建 PDF 排版窗口：{e}"))?,
        );
        let markup =
            serde_json::to_string(&(PREFIX.to_owned() + &html)).map_err(|e| e.to_string())?;
        if script(
            &view.0,
            format!("document.open();document.write({markup});document.close(); true"),
            true,
        )
        .await?
            != "true"
        {
            return Err("WebView2 未接受 PDF 排版内容。".into());
        }
        loop {
            if script(&view.0, READY.to_owned(), false).await? == "true" {
                break;
            }
            tokio::time::sleep(Duration::from_millis(40)).await;
        }
        let (tx, rx) = oneshot::channel();
        view.0
            .with_webview(move |platform| {
                let result = (|| unsafe {
                    let webview: ICoreWebView2_16 = platform.controller().CoreWebView2()?.cast()?;
                    let env: ICoreWebView2Environment6 = platform.environment().cast()?;
                    let settings = env.CreatePrintSettings()?;
                    settings.SetPageWidth(210.0 / 25.4)?;
                    settings.SetPageHeight(297.0 / 25.4)?;
                    settings.SetShouldPrintBackgrounds(true)?;
                    settings.SetShouldPrintHeaderAndFooter(false)?;
                    let handler = PrintToPdfStreamCompletedHandler::create(Box::new(
                        move |status, stream| {
                            let result = (|| {
                                status.map_err(|e| e.to_string())?;
                                let stream = stream.ok_or("WebView2 未返回 PDF。")?;
                                let mut bytes = Vec::new();
                                let mut chunk = [0_u8; 32 * 1024];
                                loop {
                                    let mut read = 0;
                                    stream
                                        .Read(
                                            chunk.as_mut_ptr().cast(),
                                            chunk.len() as u32,
                                            Some(&mut read),
                                        )
                                        .ok()
                                        .map_err(|e| e.to_string())?;
                                    if read == 0 {
                                        break;
                                    }
                                    if bytes.len() + read as usize > 64 * 1024 * 1024 {
                                        return Err("PDF 超过 64 MiB。".into());
                                    }
                                    bytes.extend_from_slice(&chunk[..read as usize]);
                                }
                                if !bytes.starts_with(b"%PDF-") {
                                    return Err("PDF 文件签名无效。".into());
                                }
                                Ok(bytes)
                            })();
                            let _ = tx.send(result);
                            Ok(())
                        },
                    ));
                    webview.PrintToPdfStream(&settings, &handler)
                })();
                if let Err(e) = result {
                    eprintln!("WebView2 PDF: {e}");
                }
            })
            .map_err(|e| e.to_string())?;
        rx.await
            .map_err(|_| "WebView2 无法生成 PDF，请检查系统 WebView2 Runtime。")?
    }

    async fn script(
        view: &WebviewWindow,
        source: String,
        initialize: bool,
    ) -> Result<String, String> {
        let (tx, rx) = oneshot::channel();
        view.with_webview(move |platform| {
            let result = (|| unsafe {
                let core: ICoreWebView2 = platform.controller().CoreWebView2()?;
                if initialize {
                    let settings = core.Settings()?;
                    settings.SetIsScriptEnabled(false)?;
                    settings.SetIsWebMessageEnabled(false)?;
                    settings.SetAreHostObjectsAllowed(false)?;
                }
                let script = CoTaskMemPWSTR::from(source.as_str());
                let handler =
                    ExecuteScriptCompletedHandler::create(Box::new(move |status, result| {
                        let _ = tx.send(status.map(|_| result).map_err(|e| e.to_string()));
                        Ok(())
                    }));
                core.ExecuteScript(*script.as_ref().as_pcwstr(), &handler)
            })();
            if let Err(e) = result {
                eprintln!("WebView2 print layout: {e}");
            }
        })
        .map_err(|e| e.to_string())?;
        rx.await.map_err(|_| "WebView2 排版初始化失败。")?
    }
}

#[cfg(not(windows))]
mod platform {
    pub async fn print(_: &tauri::WebviewWindow, _: &str, _: String) -> Result<Vec<u8>, String> {
        Err("可检索 PDF 导出目前仅支持 Windows。".into())
    }
}
