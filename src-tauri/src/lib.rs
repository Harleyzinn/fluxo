// Fluxo Music desktop core in Rust. The interface (HTML/CSS/JS and the 252 themes) is the
// same one the Electron build used; web/tauri-bridge.js gives it the old window.electronAPI
// on top of the commands below.

mod discord;
mod legacy;
mod library;
mod media;
mod server;
mod state;
mod updater;
mod util;
mod ytdlp;

use serde_json::{json, Value};
use state::AppState;
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, LogicalSize, Manager, State, WebviewWindow};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;
use util::*;

type St<'a> = State<'a, Arc<AppState>>;

const TRAY_ID: &str = "fluxo-tray";

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn show_main_window(app: &AppHandle) {
    if let Some(win) = main_window(app) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

fn deliver_invite(app: &AppHandle, code: String) {
    if code.is_empty() {
        return;
    }
    let state = app.state::<Arc<AppState>>();
    let ready = {
        let mut desktop = state.desktop.lock().unwrap();
        if !desktop.page_ready {
            desktop.pending_invite = code.clone();
        }
        desktop.page_ready
    };
    if ready {
        show_main_window(app);
        state.emit("invite-link", json!({ "room": code }));
    }
}

fn open_path(app: &AppHandle, path: &std::path::Path) -> String {
    let _ = std::fs::create_dir_all(path);
    match app.opener().open_path(path.to_string_lossy(), None::<&str>) {
        Ok(()) => String::new(),
        Err(e) => e.to_string(),
    }
}

// ---------------------------------------------------------------- tray

fn build_tray_menu(app: &AppHandle, playing: bool, title: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let heading = if title.is_empty() { "Fluxo Music".to_string() } else { truncate(title, 60) };
    Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "title", heading, false, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "play-pause", if playing { "Pausar" } else { "Tocar" }, true, None::<&str>)?,
            &MenuItem::with_id(app, "next", "Proxima", true, None::<&str>)?,
            &MenuItem::with_id(app, "prev", "Anterior", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "show", "Mostrar Fluxo", true, None::<&str>)?,
            &MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?,
        ],
    )
}

fn sync_tray(app: &AppHandle) {
    let state = app.state::<Arc<AppState>>();
    let (enabled, playing, title) = {
        let d = state.desktop.lock().unwrap();
        (d.close_to_tray, d.playing, d.title.clone())
    };
    if !enabled {
        let _ = app.remove_tray_by_id(TRAY_ID);
        return;
    }
    let tooltip = if title.is_empty() { "Fluxo Music".to_string() } else { truncate(&format!("Fluxo Music - {title}"), 120) };
    let Ok(menu) = build_tray_menu(app, playing, &title) else { return };
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_menu(Some(menu));
        let _ = tray.set_tooltip(Some(tooltip));
        return;
    }
    let mut builder = TrayIconBuilder::with_id(TRAY_ID).menu(&menu).tooltip(tooltip).show_menu_on_left_click(false);
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    let _ = builder
        .on_menu_event(|app, event| {
            let state = app.state::<Arc<AppState>>();
            match event.id.as_ref() {
                "play-pause" | "next" | "prev" => {
                    state.send_remote_action(event.id.as_ref(), json!({}));
                }
                "show" => show_main_window(app),
                "quit" => {
                    state.desktop.lock().unwrap().quitting = true;
                    app.exit(0);
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main_window(tray.app_handle());
            }
        })
        .build(app);
}

// ---------------------------------------------------------------- global shortcuts

/// A global shortcut takes the key away from every other program, so plain keys stay
/// in-app only; they need Ctrl/Alt/Shift/Super or an F-key.
fn is_safe_accelerator(accelerator: &str) -> bool {
    let parts: Vec<&str> = accelerator.split('+').map(str::trim).filter(|p| !p.is_empty()).collect();
    let Some(key) = parts.last() else { return false };
    let mods = &parts[..parts.len() - 1];
    let is_mod = |p: &&str| {
        matches!(p.to_ascii_lowercase().as_str(), "ctrl" | "control" | "cmd" | "command" | "cmdorctrl" | "commandorcontrol" | "alt" | "option" | "altgr" | "shift" | "super" | "meta")
    };
    let has_modifier = mods.iter().any(is_mod);
    let only_shift = mods.iter().all(|p| p.eq_ignore_ascii_case("shift"));
    let printable = key.chars().count() == 1 || key.eq_ignore_ascii_case("space") || key.eq_ignore_ascii_case("plus");
    let lower = key.to_ascii_lowercase();
    if lower.starts_with('f') && lower[1..].parse::<u8>().map(|n| (1..=24).contains(&n)).unwrap_or(false) {
        return true;
    }
    if lower.starts_with("media") || lower.starts_with("volume") {
        return true;
    }
    has_modifier && !(only_shift && printable)
}

/// Electron accelerator names to the names the global-hotkey crate reads.
fn to_shortcut(accelerator: &str) -> Option<Shortcut> {
    let mapped: Vec<String> = accelerator
        .split('+')
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .map(|p| match p.to_ascii_lowercase().as_str() {
            "mediaplaypause" => "MediaPlayPause".into(),
            "medianexttrack" => "MediaTrackNext".into(),
            "mediaprevioustrack" => "MediaTrackPrevious".into(),
            "mediastop" => "MediaStop".into(),
            "volumeup" => "AudioVolumeUp".into(),
            "volumedown" => "AudioVolumeDown".into(),
            "volumemute" => "AudioVolumeMute".into(),
            "return" => "Enter".into(),
            "plus" => "Equal".into(),
            "up" => "ArrowUp".into(),
            "down" => "ArrowDown".into(),
            "left" => "ArrowLeft".into(),
            "right" => "ArrowRight".into(),
            "esc" => "Escape".into(),
            "option" | "altgr" => "Alt".into(),
            "meta" | "command" | "cmd" => "Super".into(),
            "cmdorctrl" | "commandorcontrol" => "CommandOrControl".into(),
            _ => p.to_string(),
        })
        .collect();
    mapped.join("+").parse::<Shortcut>().ok()
}

fn register_shortcuts(app: &AppHandle, hotkeys: &Value) -> Value {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let enabled = hotkeys.get("globalEnabled").map(|v| v.as_bool().unwrap_or(!v.is_null())).unwrap_or(false);
    let mut registered: Vec<String> = Vec::new();
    let mut skipped: Vec<Value> = Vec::new();
    if !enabled {
        return json!({ "enabled": false, "registered": registered, "skipped": skipped });
    }
    let try_register = |accelerator: &str, action: &'static str, busy_reason: &str, registered: &mut Vec<String>, skipped: &mut Vec<Value>| {
        let ok = to_shortcut(accelerator)
            .map(|shortcut| {
                gs.on_shortcut(shortcut, move |app, _sc, event| {
                    if event.state == ShortcutState::Pressed {
                        app.state::<Arc<AppState>>().emit("global-shortcut-action", json!(action));
                    }
                })
                .is_ok()
            })
            .unwrap_or(false);
        if ok {
            registered.push(accelerator.to_string());
        } else if !busy_reason.is_empty() {
            skipped.push(json!({ "action": action, "key": accelerator, "reason": busy_reason }));
        }
    };
    for action in ["playPause", "volUp", "volDown", "nextTrack", "prevTrack"] {
        let accelerator = s(hotkeys, action).trim().to_string();
        if accelerator.is_empty() {
            continue;
        }
        if !is_safe_accelerator(&accelerator) {
            skipped.push(json!({ "action": action, "key": accelerator, "reason": "needs-modifier" }));
            continue;
        }
        try_register(&accelerator, action, "in-use", &mut registered, &mut skipped);
    }
    // The keyboard's media keys always work while global shortcuts are on.
    for (key, action) in [("MediaPlayPause", "playPause"), ("MediaNextTrack", "nextTrack"), ("MediaPreviousTrack", "prevTrack")] {
        if !registered.iter().any(|r| r == key) {
            try_register(key, action, "", &mut registered, &mut skipped);
        }
    }
    json!({ "enabled": true, "registered": registered, "skipped": skipped })
}

// ---------------------------------------------------------------- commands: window

#[tauri::command]
fn minimize_window(window: WebviewWindow) {
    let _ = window.minimize();
}

#[tauri::command]
fn close_window(window: WebviewWindow) {
    let _ = window.close();
}

#[tauri::command]
fn toggle_fullscreen(window: WebviewWindow) {
    let full = window.is_fullscreen().unwrap_or(false);
    let _ = window.set_fullscreen(!full);
}

#[tauri::command]
fn toggle_always_on_top(window: WebviewWindow, is_pinned: bool) {
    let _ = window.set_always_on_top(is_pinned);
}

#[tauri::command]
fn toggle_mini_player(window: WebviewWindow, state: St, is_mini: bool) {
    if is_mini {
        if let (Ok(pos), Ok(size)) = (window.outer_position(), window.inner_size()) {
            state.desktop.lock().unwrap().normal_bounds = Some((pos, size));
        }
        let _ = window.set_min_size(Some(LogicalSize::new(480.0, 110.0)));
        let _ = window.set_size(LogicalSize::new(580.0, 110.0));
        let _ = window.set_always_on_top(true);
    } else {
        let _ = window.set_min_size(Some(LogicalSize::new(800.0, 600.0)));
        match state.desktop.lock().unwrap().normal_bounds.take() {
            Some((pos, size)) => {
                let _ = window.set_size(size);
                let _ = window.set_position(pos);
            }
            None => {
                let _ = window.set_size(LogicalSize::new(1200.0, 750.0));
                let _ = window.center();
            }
        }
        let _ = window.set_always_on_top(false);
    }
}

#[tauri::command]
fn page_ready(state: St) -> String {
    let mut desktop = state.desktop.lock().unwrap();
    desktop.page_ready = true;
    std::mem::take(&mut desktop.pending_invite)
}

#[tauri::command]
fn playback_state(app: AppHandle, state: St, payload: Value) {
    let playing = payload.get("playing").and_then(Value::as_bool).unwrap_or(false);
    let title = truncate(&s(&payload, "title"), 120);
    let clean_list = |key: &str| -> Vec<String> {
        payload.get(key).and_then(Value::as_array).map(|l| l.iter().take(8).map(|i| truncate(&value_str(i), 140)).filter(|t| !t.is_empty()).collect()).unwrap_or_default()
    };
    let thumb = s(&payload, "thumbnail");
    *state.public_state.lock().unwrap() = json!({
        "playing": playing,
        "title": truncate(&s(&payload, "trackTitle"), 160),
        "artist": truncate(&s(&payload, "artist"), 120),
        "thumbnail": if thumb.starts_with("https://") { truncate(&thumb, 600) } else { String::new() },
        "upNext": clean_list("upNext"),
        "requests": clean_list("requests"),
    });
    let changed = {
        let mut d = state.desktop.lock().unwrap();
        let changed = d.playing != playing || d.title != title;
        d.playing = playing;
        d.title = title;
        changed
    };
    if changed {
        sync_tray(&app);
    }
}

#[tauri::command]
fn desktop_settings(app: AppHandle, state: St, settings: Value) {
    state.desktop.lock().unwrap().close_to_tray = settings.get("closeToTray").and_then(Value::as_bool).unwrap_or(false);
    sync_tray(&app);
}

#[tauri::command]
fn register_global_shortcuts(app: AppHandle, hotkeys: Value) -> Value {
    register_shortcuts(&app, if hotkeys.is_object() { &hotkeys } else { &Value::Null })
}

#[tauri::command]
fn unregister_global_shortcuts(app: AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

#[tauri::command]
fn now_playing_widget_open() -> bool {
    false
}

#[tauri::command]
fn now_playing_widget_update(state: St, payload: Value) {
    *state.now_playing.lock().unwrap() = if payload.is_object() { payload } else { json!({}) };
}

// ---------------------------------------------------------------- commands: media

#[tauri::command]
async fn search_audio(state: St<'_>, query: String) -> Result<Value, String> {
    media::search_audio(&state, &query).await.map_err(|e| {
        library::record_error(&state, "busca", &e, "");
        "Falha ao buscar no YouTube.".to_string()
    })
}

fn force_refresh(options: &Value) -> bool {
    options.get("forceRefresh").and_then(Value::as_bool).unwrap_or(false)
}

#[tauri::command]
async fn get_stream_url(state: St<'_>, id: Value, quality: Option<String>, options: Option<Value>) -> Result<Value, String> {
    let quality = quality.unwrap_or_else(|| "audio".into());
    let resolved = media::resolve_track_stream(&state, &id, &quality, force_refresh(&options.unwrap_or_default())).await?;
    Ok(resolved.get("url").cloned().unwrap_or(Value::Null))
}

#[tauri::command]
async fn resolve_track_stream(state: St<'_>, track: Value, quality: Option<String>, options: Option<Value>) -> Result<Value, String> {
    let quality = quality.unwrap_or_else(|| "audio".into());
    media::resolve_track_stream(&state, &track, &quality, force_refresh(&options.unwrap_or_default())).await
}

#[tauri::command]
async fn get_spotify_info(state: St<'_>, url: String) -> Result<Value, String> {
    Ok(media::spotify_info(&state, &url).await.unwrap_or_else(|e| json!({ "error": e })))
}

#[tauri::command]
async fn get_deezer_info(state: St<'_>, url: String) -> Result<Value, String> {
    Ok(media::deezer_info(&state, &url).await.unwrap_or_else(|e| json!({ "error": e })))
}

#[tauri::command]
async fn download_audio(state: St<'_>, id: Value, title: Value, collection_title: Option<String>) -> Result<Value, String> {
    let title = value_str(&title);
    let collection = collection_title.unwrap_or_default();
    let mut folder = state.library_root();
    if !collection.trim().is_empty() {
        folder = folder.join(sanitize_file_name(&collection, "Playlist"));
    }
    let target_source = { let t = value_str(&id); if t.is_empty() { title.clone() } else { t } };
    let target = normalize_youtube_target(&target_source);
    Ok(media::save_audio(&state, &target, folder, &sanitize_file_name(&title, "Fluxo Track"), "mp3", None).await)
}

#[tauri::command]
async fn convert_current_track(state: St<'_>, track: Value, format: Option<String>) -> Result<Value, String> {
    if library::is_local_track(&track) {
        return Ok(json!({ "success": false, "error": "Esta faixa ja e um arquivo no seu PC." }));
    }
    let format = format.unwrap_or_default().to_ascii_lowercase();
    let format = if ["mp3", "m4a", "wav", "opus", "flac"].contains(&format.as_str()) { format } else { "mp3".into() };
    let folder = state.library_root().join("Convertidos");
    let title = sanitize_file_name(&s(&track, "title"), "Fluxo Convertido");
    Ok(media::save_audio(&state, &track_target_from_payload(&track), folder, &title, &format, None).await)
}

#[tauri::command]
async fn export_track_sample(state: St<'_>, track: Value, start_seconds: Option<f64>, end_seconds: Option<f64>) -> Result<Value, String> {
    if library::is_local_track(&track) {
        return Ok(json!({ "success": false, "error": "Esta faixa ja e um arquivo no seu PC." }));
    }
    let start = start_seconds.unwrap_or(0.0).max(0.0);
    let end = end_seconds.filter(|e| *e > 0.0).unwrap_or(start + 30.0).max(start + 1.0);
    let base = { let t = s(&track, "title"); if t.is_empty() { "Fluxo Sample".into() } else { t } };
    let title = sanitize_file_name(&format!("{base} {}-{}", format_seconds_label(start), format_seconds_label(end)), "Fluxo Sample");
    let folder = state.library_root().join("Samples");
    Ok(media::save_audio(&state, &track_target_from_payload(&track), folder, &title, "mp3", Some((start, end))).await)
}

#[tauri::command]
fn stream_cache_clear(state: St) -> Value {
    state.stream_cache.lock().unwrap().clear();
    json!({ "success": true })
}

#[tauri::command]
async fn diagnose_media(state: St<'_>, track: Value, quality: Option<String>) -> Result<Value, String> {
    let quality = quality.unwrap_or_else(|| "audio".into());
    let target = track_target_from_payload(&track);
    let started = std::time::Instant::now();
    let bin = state.ytdlp.binary.to_string_lossy().to_string();
    let mut result = json!({
        "ok": false, "quality": quality, "target": target, "generatedAt": iso_now(),
        "checks": [{ "name": "yt-dlp", "ok": state.ytdlp.exists(), "detail": bin }],
        "metadata": null, "reason": ""
    });
    if target.is_empty() {
        result["reason"] = json!("Faixa sem URL, ID ou termo de busca para diagnosticar.");
        return Ok(result);
    }
    if !state.ytdlp.exists() {
        result["reason"] = json!("yt-dlp nao foi encontrado no pacote do Fluxo.");
        return Ok(result);
    }
    result["metadata"] = json!({ "title": s(&track, "title"), "extractor": s(&track, "source"), "duration": track.get("duration").cloned().unwrap_or(json!(0)) });
    let outcome: Result<(bool, String), String> = async {
        let stream = media::resolve_track_stream(&state, &track, &quality, true).await?;
        let url = s(&stream, "url");
        if url.is_empty() {
            return Err("Nao foi possivel resolver esta faixa.".into());
        }
        let res = state.http.get(&url).header("Range", "bytes=0-2047").timeout(Duration::from_secs(12)).send().await.map_err(|e| e.to_string())?;
        let kind = res.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        let lower = kind.to_ascii_lowercase();
        let ok = res.status().is_success() && ["audio", "video", "octet-stream", "mpegurl"].iter().any(|k| lower.contains(k));
        let code = res.status().as_u16();
        Ok((ok, if ok { format!("Servidor entregou midia: HTTP {code} ({kind}).") } else { format!("Servidor recusou a midia: HTTP {code} ({kind}).") }))
    }
    .await;
    match outcome {
        Ok((ok, reason)) => {
            result["ok"] = json!(ok);
            result["reason"] = json!(reason);
            result["checks"].as_array_mut().unwrap().push(json!({ "name": "Entrega de midia", "ok": ok, "detail": reason }));
        }
        Err(error) => {
            let friendly = friendly_media_error(&error);
            result["reason"] = json!(friendly);
            result["raw"] = json!(truncate(&error, 1200));
            result["checks"].as_array_mut().unwrap().push(json!({ "name": "stream", "ok": false, "detail": friendly }));
        }
    }
    result["elapsedMs"] = json!(started.elapsed().as_millis() as u64);
    Ok(result)
}

#[tauri::command]
async fn network_diagnostics_run(state: St<'_>) -> Result<Value, String> {
    async fn timed(state: &AppState, url: &str) -> Value {
        let start = std::time::Instant::now();
        match state.http.get(url).timeout(Duration::from_millis(6500)).send().await {
            Ok(res) => {
                let ok = res.status().is_success();
                json!({ "url": url, "ok": ok, "status": res.status().as_u16(), "error": if ok { String::new() } else { format!("HTTP {}", res.status().as_u16()) }, "ms": start.elapsed().as_millis() as u64 })
            }
            Err(e) => json!({ "url": url, "ok": false, "status": 0, "ms": start.elapsed().as_millis() as u64, "error": if e.is_timeout() { "timeout".into() } else { e.to_string() } }),
        }
    }
    fn search_check(label: &str, start: std::time::Instant, result: Result<Result<Vec<Value>, String>, tokio::time::error::Elapsed>) -> Value {
        let ms = start.elapsed().as_millis() as u64;
        match result {
            Ok(Ok(tracks)) => json!({ "label": label, "ok": !tracks.is_empty(), "ms": ms, "error": if tracks.is_empty() { "Sem resultados" } else { "" } }),
            _ => json!({ "label": label, "ok": false, "ms": ms, "error": "Busca indisponivel ou lenta" }),
        }
    }
    let t0 = std::time::Instant::now();
    let (yt, sc, spotify, firebase) = tokio::join!(
        tokio::time::timeout(Duration::from_secs(8), media::search_youtube(&state, "Kamaitachi Carnaval", 1)),
        tokio::time::timeout(Duration::from_secs(8), media::search_soundcloud(&state, "Tycho Awake", 1)),
        timed(&state, "https://open.spotify.com"),
        timed(&state, "https://fluxo-music-default-rtdb.firebaseio.com/rooms/ZZZZ/createdAt.json"),
    );
    let checks = vec![search_check("Busca YouTube", t0, yt), search_check("Busca SoundCloud", t0, sc), spotify, firebase];
    let online = checks.iter().any(|c| c["ok"] == true);
    let cache_size = state.stream_cache.lock().unwrap().len();
    let warmup = state.warmup.lock().unwrap().clone();
    let server = state.control_server.lock().unwrap().clone();
    Ok(json!({
        "generatedAt": iso_now(), "online": online, "checks": checks, "streamCacheSize": cache_size, "inflightStreams": 0,
        "ytDlpPath": state.ytdlp.binary.to_string_lossy(), "ytDlpExists": state.ytdlp.exists(),
        "jsRuntimeExists": state.ytdlp.js_runtime.exists(), "ytDlpWarmup": warmup, "controlServer": server,
        "pluginsPath": state.plugins_dir().to_string_lossy()
    }))
}

// ---------------------------------------------------------------- commands: library, plugins, info

#[tauri::command]
fn local_library_list(state: St) -> Value {
    library::scan_library(&state)
}

#[tauri::command]
fn local_library_open_folder(app: AppHandle, state: St) -> String {
    open_path(&app, &state.library_root())
}

#[tauri::command]
fn plugins_list(state: St) -> Value {
    library::scan_plugins(&state)
}

#[tauri::command]
fn plugins_open_folder(app: AppHandle, state: St) -> Value {
    let _ = library::scan_plugins(&state);
    let dir = state.plugins_dir();
    open_path(&app, &dir);
    json!({ "success": true, "directory": dir.to_string_lossy() })
}

#[tauri::command]
fn external_url_open(app: AppHandle, url: String) -> Value {
    let clean = url.trim().trim_end_matches('/').to_string();
    if clean != "https://livepix.gg/devpotato" {
        return json!({ "success": false, "error": "URL externa nao autorizada." });
    }
    let _ = app.opener().open_url(&clean, None::<&str>);
    json!({ "success": true, "url": clean })
}

#[tauri::command]
async fn cover_palette(state: St<'_>, url: String) -> Result<Value, String> {
    Ok(library::cover_palette(&state, &url).await.unwrap_or_else(|e| json!({ "error": e })))
}

#[tauri::command]
fn error_report_record(state: St, entry: Value) {
    library::record_error(&state, "pagina", &s(&entry, "message"), &s(&entry, "stack"));
}

#[tauri::command]
fn error_report_get(app: AppHandle, state: St) -> String {
    library::error_report(&state, &app.package_info().version.to_string())
}

#[tauri::command]
fn error_report_open_folder(app: AppHandle, state: St) -> String {
    open_path(&app, &state.logs_dir())
}

#[tauri::command]
fn app_info_get(app: AppHandle, state: St) -> Value {
    let platform = match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    };
    let app_path = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_string_lossy().to_string())).unwrap_or_default();
    let warmup = state.warmup.lock().unwrap().clone();
    let server = state.control_server.lock().unwrap().clone();
    json!({
        "version": app.package_info().version.to_string(),
        "isPackaged": !cfg!(debug_assertions),
        "argv": std::env::args().collect::<Vec<_>>(),
        "platform": platform,
        "runtime": "tauri",
        "appPath": app_path,
        "userDataPath": state.user_data.to_string_lossy(),
        "downloadsPath": state.downloads_dir().to_string_lossy(),
        "discord": state.discord.status(),
        "ytDlpPath": state.ytdlp.binary.to_string_lossy(),
        "ytDlpWarmup": warmup,
        "controlServer": server,
        "pluginsPath": state.plugins_dir().to_string_lossy()
    })
}

// ---------------------------------------------------------------- commands: phone remote and Discord

#[tauri::command]
async fn phone_remote_get(state: St<'_>) -> Result<Value, String> {
    Ok(server::phone_remote_info(&state).await)
}

#[tauri::command]
async fn phone_remote_set(state: St<'_>, options: Value) -> Result<Value, String> {
    let enabled = options.get("enabled").and_then(Value::as_bool).unwrap_or(false);
    let renew = options.get("renew").and_then(Value::as_bool).unwrap_or(false);
    Ok(server::set_phone_remote(state.inner().clone(), enabled, renew).await)
}

#[tauri::command]
fn discord_presence_update(state: St, track: Value, play_state: Option<String>) {
    let app = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || discord::Discord::update(app, track, play_state.unwrap_or_else(|| "playing".into())));
}

#[tauri::command]
fn discord_presence_clear(state: St) {
    let app = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || discord::Discord::clear(&app));
}

#[tauri::command]
fn discord_status_get(state: St) -> Value {
    state.discord.status()
}

#[tauri::command]
async fn discord_presence_reset(state: St<'_>) -> Result<Value, String> {
    let app = state.inner().clone();
    let _ = tauri::async_runtime::spawn_blocking(move || discord::Discord::reset(&app)).await;
    Ok(state.discord.status())
}

#[tauri::command]
async fn discord_presence_test(state: St<'_>) -> Result<Value, String> {
    let now = now_ms() as f64;
    let track = json!({
        "title": "Teste do Fluxo RPC", "artist": "Fluxo Music", "thumbnail": "", "url": "https://www.youtube.com/",
        "fluxoUrl": state::FLUXO_RPC_URL, "progressText": "0:11 / 3:39", "startedAt": now - 11000.0, "endsAt": now + 208000.0
    });
    let app = state.inner().clone();
    let _ = tauri::async_runtime::spawn_blocking(move || discord::Discord::update(app, track, "playing".into())).await;
    Ok(state.discord.status())
}

#[tauri::command]
fn legacy_storage_take(state: St) -> Value {
    legacy::take(&state.user_data)
}

#[tauri::command]
fn legacy_storage_done(state: St, count: usize) {
    legacy::mark_done(&state.user_data, count);
}

// ---------------------------------------------------------------- app

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            show_main_window(app);
            deliver_invite(app, find_invite_in_args(argv));
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let resource_dir = app.path().resource_dir().ok();
            let user_data = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("fluxo-music"));
            let _ = std::fs::create_dir_all(&user_data);
            let state = Arc::new(AppState::new(resource_dir, user_data));
            let _ = state.app.set(handle.clone());
            state.desktop.lock().unwrap().pending_invite = find_invite_in_args(std::env::args());
            app.manage(state.clone());

            {
                use tauri_plugin_deep_link::DeepLinkExt;
                // The installer writes fluxo:// itself, only when the person asked for it
                // (install.json beside the exe marks an installed copy). A loose copy registers.
                #[cfg(any(windows, target_os = "linux"))]
                {
                    let installed = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("install.json").exists())).unwrap_or(false);
                    if !installed {
                        let _ = app.deep_link().register_all();
                    }
                }
                let h = handle.clone();
                app.deep_link().on_open_url(move |event| {
                    let code = find_invite_in_args(event.urls().into_iter().map(|u| u.to_string()));
                    deliver_invite(&h, code);
                });
            }

            let server_state = state.clone();
            tauri::async_runtime::block_on(server::start_control_server(server_state));

            tauri::async_runtime::spawn(updater::run(state.clone()));

            let warm = state.clone();
            tauri::async_runtime::spawn(async move {
                let started = std::time::Instant::now();
                let result = warm.ytdlp.version().await;
                let elapsed = started.elapsed().as_millis() as u64;
                *warm.warmup.lock().unwrap() = match result {
                    Ok(version) => json!({ "ok": true, "done": true, "version": version, "elapsedMs": elapsed, "error": "" }),
                    Err(e) => json!({ "ok": false, "done": true, "version": "", "elapsedMs": elapsed, "error": e.0 }),
                };
            });

            if let Some(win) = main_window(&handle) {
                // Started with Windows: stay out of the way until the person opens it.
                if std::env::args().any(|a| a == "--autostart") {
                    let _ = win.minimize();
                }
                let h = handle.clone();
                win.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        let state = h.state::<Arc<AppState>>();
                        let keep = {
                            let d = state.desktop.lock().unwrap();
                            d.close_to_tray && !d.quitting
                        };
                        if keep {
                            api.prevent_close();
                            if let Some(w) = main_window(&h) {
                                let _ = w.hide();
                            }
                        }
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            minimize_window, close_window, toggle_fullscreen, toggle_always_on_top, toggle_mini_player,
            page_ready, playback_state, desktop_settings, register_global_shortcuts, unregister_global_shortcuts,
            now_playing_widget_open, now_playing_widget_update,
            search_audio, get_stream_url, resolve_track_stream, get_spotify_info, get_deezer_info,
            download_audio, convert_current_track, export_track_sample, stream_cache_clear, diagnose_media,
            network_diagnostics_run, local_library_list, local_library_open_folder, plugins_list, plugins_open_folder,
            external_url_open, cover_palette, error_report_record, error_report_get, error_report_open_folder,
            app_info_get, phone_remote_get, phone_remote_set, discord_presence_update, discord_presence_clear,
            discord_status_get, discord_presence_reset, discord_presence_test, legacy_storage_take, legacy_storage_done
        ])
        .run(tauri::generate_context!())
        .expect("falha ao iniciar o Fluxo Music");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accelerators() {
        assert!(is_safe_accelerator("Ctrl+Shift+P"));
        assert!(is_safe_accelerator("F8"));
        assert!(!is_safe_accelerator("Space"));
        assert!(!is_safe_accelerator("Shift+A"));
        assert!(to_shortcut("Ctrl+Alt+Right").is_some());
        assert!(to_shortcut("MediaNextTrack").is_some());
        assert!(to_shortcut("CmdOrCtrl+Plus").is_some());
    }
}
