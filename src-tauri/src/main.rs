//! Vela Tauri 2 shell. Window setup, single-instance forwarding, argv file
//! opening and the file IPC commands. Security model mirrors the Electron
//! shell: writes only to files opened this session, and path reads only for
//! files in the Rust-side authoritative recent list.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;
use vela_lib::core::{
    display_path, extract_markdown_args, is_markdown_path, read_markdown_payload, resolve_path,
    FilePayload, PendingQueue, SessionWhitelist, MAX_READ_BYTES,
};
use vela_lib::recent::{RecentFileService, DEFAULT_MAX_ENTRIES};

const RECENT_STORAGE_FILE: &str = "recent-files.json";

pub struct AppState {
    pub whitelist: Mutex<SessionWhitelist>,
    pub pending: Mutex<PendingQueue>,
    pub recent: Mutex<RecentFileService>,
    pub renderer_ready: AtomicBool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveResult {
    pub ok: bool,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAsRequest {
    pub content: String,
    pub default_name: Option<String>,
    pub current_file_path: Option<String>,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SaveAsResult {
    pub ok: bool,
    pub canceled: Option<bool>,
    pub file_path: Option<String>,
    pub name: Option<String>,
    pub folder: Option<String>,
    pub size_bytes: Option<u64>,
    pub last_modified_ms: Option<i64>,
    pub error: Option<String>,
}

/// Deliver argv/singleton file paths: queue for the renderer handshake until
/// it is ready, then emit directly. Every delivered file is registered into
/// the session write whitelist and the recent list (the user explicitly
/// opened it). Mirrors electron/main.cjs behavior including the fix for the
/// "window exists but renderer not ready" dropped-message gap.
fn forward_files(app: &AppHandle, args: Vec<String>) {
    let state = app.state::<AppState>();
    for p in extract_markdown_args(args, |s| Path::new(s).is_file()) {
        let mut payload = match read_markdown_payload(Path::new(&p), MAX_READ_BYTES) {
            Ok(pl) => pl,
            Err(_) => continue,
        };
        if let Some(resolved) = resolve_path(&p) {
            payload.file_path = display_path(&resolved);
        }
        state
            .whitelist
            .lock()
            .expect("whitelist poisoned")
            .register(&payload.file_path);
        state
            .recent
            .lock()
            .expect("recent poisoned")
            .add_path(&payload.file_path, None);

        let ready = state.renderer_ready.load(Ordering::SeqCst);
        let mut delivered = false;
        if ready {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.emit("vela:open-file", &payload);
                delivered = true;
            }
        }
        if !delivered {
            state
                .pending
                .lock()
                .expect("pending poisoned")
                .push(payload);
        }
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn get_initial_files(state: State<AppState>) -> Vec<FilePayload> {
    state.renderer_ready.store(true, Ordering::SeqCst);
    let drained = state.pending.lock().expect("pending poisoned").drain();
    let mut whitelist = state.whitelist.lock().expect("whitelist poisoned");
    let mut recent = state.recent.lock().expect("recent poisoned");
    for p in &drained {
        // Registered at queue time already; idempotent, keeps recent fresh.
        whitelist.register(&p.file_path);
        recent.add_path(&p.file_path, None);
    }
    drained
}

/// Renderer-initiated open by path. Gated by the Rust-side recent list:
/// only files the user opened before are readable, everything else is
/// rejected before any I/O. A successful read registers the session write
/// whitelist ("user-opened files are writable").
#[tauri::command]
fn open_markdown_file(path: String, state: State<AppState>) -> Option<FilePayload> {
    let mut recent = state.recent.lock().expect("recent poisoned");
    let payload =
        recent.open_by_path(&path, |p| read_markdown_payload(p, MAX_READ_BYTES));
    if let Some(pl) = &payload {
        state.whitelist.lock().expect("whitelist poisoned").register(&pl.file_path);
    }
    payload
}

#[tauri::command]
fn save_markdown_file(file_path: String, content: String, state: State<AppState>) -> SaveResult {
    if !is_markdown_path(&file_path) {
        return SaveResult {
            ok: false,
            error: Some("save rejected: extension must be .md/.markdown/.mdx/.txt".to_string()),
        };
    }
    if !state.whitelist.lock().expect("whitelist poisoned").can_write(&file_path) {
        return SaveResult {
            ok: false,
            error: Some("save rejected: file was not opened in this session".to_string()),
        };
    }
    match std::fs::write(&file_path, content) {
        Ok(_) => SaveResult { ok: true, error: None },
        Err(e) => SaveResult {
            ok: false,
            error: Some(format!("write failed: {}", e)),
        },
    }
}

/// Save As: dialog plugin picks the target; the user's explicit pick is the
/// authorization, so the saved file joins the session whitelist and the
/// recent list. Extension rules match the Electron save-as path.
#[tauri::command(async)]
fn save_as_markdown_file(
    request: SaveAsRequest,
    app: AppHandle,
    state: State<'_, AppState>,
) -> SaveAsResult {
    let mut dialog = app
        .dialog()
        .file()
        .add_filter("Markdown Files", &["md", "markdown", "mdx", "txt"]);
    if let Some(name) = &request.default_name {
        dialog = dialog.set_file_name(name);
    }
    let Some(chosen) = dialog.blocking_save_file() else {
        return SaveAsResult {
            ok: false,
            canceled: Some(true),
            ..Default::default()
        };
    };
    let Some(path) = chosen.as_path() else {
        return SaveAsResult {
            ok: false,
            error: Some("save-as rejected: invalid path".to_string()),
            ..Default::default()
        };
    };
    let path_str = path.to_string_lossy().to_string();
    if !is_markdown_path(&path_str) {
        return SaveAsResult {
            ok: false,
            error: Some("save-as rejected: extension must be .md/.markdown/.mdx/.txt".to_string()),
            ..Default::default()
        };
    }
    if let Err(e) = std::fs::write(path, &request.content) {
        return SaveAsResult {
            ok: false,
            error: Some(format!("write failed: {}", e)),
            ..Default::default()
        };
    }
    let resolved = resolve_path(&path_str)
        .unwrap_or_else(|| path.to_path_buf());
    let file_path = display_path(&resolved);
    state.whitelist.lock().expect("whitelist poisoned").register(&file_path);
    state.recent.lock().expect("recent poisoned").add_path(&file_path, None);
    let name = resolved
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let folder = resolved
        .parent()
        .and_then(|d| d.file_name())
        .and_then(|n| n.to_str())
        .unwrap_or("local")
        .to_string();
    let size = std::fs::metadata(&resolved).map(|m| m.len()).unwrap_or(0);
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    SaveAsResult {
        ok: true,
        canceled: Some(false),
        file_path: Some(file_path),
        name: Some(name),
        folder: Some(folder),
        size_bytes: Some(size),
        last_modified_ms: Some(now),
        error: None,
    }
}

/// Expose the recent list for the renderer's display cache (authority stays
/// here). Not wired into UI yet; available for the next phase.
#[tauri::command]
fn list_recent_files(state: State<AppState>) -> Vec<vela_lib::recent::RecentEntry> {
    state.recent.lock().expect("recent poisoned").list()
}

/// Open an external http(s) URL in the system browser. Equivalent of the
/// Electron shell's setWindowOpenHandler -> shell.openExternal. Only
/// http(s) schemes pass; everything else (file:, javascript:, ...) is
/// rejected.
#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return Err("open_external rejected: only http(s) URLs are allowed".to_string());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn remove_recent_file(path: String, state: State<AppState>) -> bool {
    state.recent.lock().expect("recent poisoned").remove_path(&path)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            forward_files(app, argv.into_iter().skip(1).collect());
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            app.manage(AppState {
                whitelist: Mutex::new(SessionWhitelist::default()),
                pending: Mutex::new(PendingQueue::default()),
                recent: Mutex::new(RecentFileService::with_max_entries(
                    Some(data_dir.join(RECENT_STORAGE_FILE)),
                    DEFAULT_MAX_ENTRIES,
                )),
                renderer_ready: AtomicBool::new(false),
            });
            // Files passed to the first launch (double-click / CLI).
            forward_files(
                app.handle(),
                std::env::args().skip(1).collect(),
            );
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_initial_files,
            open_markdown_file,
            save_markdown_file,
            save_as_markdown_file,
            list_recent_files,
            remove_recent_file,
            open_external
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
