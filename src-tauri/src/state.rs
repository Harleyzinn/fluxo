// Everything the backend keeps between calls. One instance lives in Tauri's managed state.

use crate::ytdlp::YtDlp;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;
use tauri::{AppHandle, Emitter};

pub const STREAM_CACHE_TTL_MS: u64 = 45 * 60 * 1000;
pub const STREAM_PROXY_TTL_MS: u64 = 50 * 60 * 1000;
pub const STREAM_CHUNK_BYTES: u64 = 1024 * 1024;
pub const DISCORD_CLIENT_ID: &str = "1487787955186565250";
pub const FLUXO_RPC_URL: &str = "https://github.com/Harleyzinn/fluxo";

pub struct CachedUrl {
    pub url: String,
    pub expires_at: u64,
}

pub struct ProxyEntry {
    pub url: String,
    pub target: String,
    pub quality: String,
    pub touched: Instant,
}

#[derive(Default)]
pub struct DesktopState {
    pub close_to_tray: bool,
    pub playing: bool,
    pub title: String,
    pub quitting: bool,
    pub pending_invite: String,
    pub page_ready: bool,
    pub normal_bounds: Option<(tauri::PhysicalPosition<i32>, tauri::PhysicalSize<u32>)>,
}

pub struct AppState {
    pub app: OnceLock<AppHandle>,
    pub http: reqwest::Client,
    pub ytdlp: YtDlp,
    pub user_data: PathBuf,
    pub stream_cache: Mutex<HashMap<String, CachedUrl>>,
    pub stream_locks: Mutex<HashMap<String, Arc<tokio::sync::Mutex<()>>>>,
    pub proxy_entries: Mutex<HashMap<String, ProxyEntry>>,
    pub local_tokens: Mutex<HashMap<String, PathBuf>>,
    /// HLS proxy sessions (YouTube video): token -> last use.
    pub hls_sessions: Mutex<HashMap<String, std::time::Instant>>,
    pub control_server: Mutex<Value>,
    pub public_state: Mutex<Value>,
    pub now_playing: Mutex<Value>,
    pub desktop: Mutex<DesktopState>,
    pub errors: Mutex<Vec<Value>>,
    pub warmup: Mutex<Value>,
    pub soundcloud_client: Mutex<Option<(String, u64)>>,
    pub discord: crate::discord::Discord,
    pub phone: tokio::sync::Mutex<crate::server::PhoneRemote>,
}

impl AppState {
    pub fn new(resource_dir: Option<PathBuf>, user_data: PathBuf) -> Self {
        let http = reqwest::Client::builder()
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36")
            .connect_timeout(std::time::Duration::from_secs(10))
            .build()
            .expect("cliente http");
        AppState {
            app: OnceLock::new(),
            http,
            ytdlp: YtDlp::locate(resource_dir),
            user_data,
            stream_cache: Mutex::new(HashMap::new()),
            stream_locks: Mutex::new(HashMap::new()),
            proxy_entries: Mutex::new(HashMap::new()),
            local_tokens: Mutex::new(HashMap::new()),
            hls_sessions: Mutex::new(HashMap::new()),
            control_server: Mutex::new(json!({ "enabled": false, "host": "127.0.0.1", "port": null, "url": "", "lastError": "" })),
            public_state: Mutex::new(json!({ "playing": false, "title": "", "artist": "", "thumbnail": "", "upNext": [], "requests": [] })),
            now_playing: Mutex::new(Value::Null),
            desktop: Mutex::new(DesktopState::default()),
            errors: Mutex::new(Vec::new()),
            warmup: Mutex::new(json!({ "ok": false, "done": false, "version": "", "elapsedMs": 0, "error": "" })),
            soundcloud_client: Mutex::new(None),
            discord: crate::discord::Discord::new(),
            phone: tokio::sync::Mutex::new(crate::server::PhoneRemote::default()),
        }
    }

    pub fn emit(&self, event: &str, payload: Value) {
        if let Some(app) = self.app.get() {
            let _ = app.emit(event, payload);
        }
    }

    pub fn control_url(&self) -> String {
        self.control_server.lock().unwrap().get("url").and_then(Value::as_str).unwrap_or("").to_string()
    }

    pub fn send_remote_action(&self, action: &str, payload: Value) -> bool {
        if self.app.get().is_none() {
            return false;
        }
        self.emit(
            "remote-control-action",
            json!({ "action": action.trim(), "payload": payload, "receivedAt": crate::util::now_ms() }),
        );
        true
    }

    pub fn downloads_dir(&self) -> PathBuf {
        dirs::download_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join("Downloads"))
    }

    pub fn library_root(&self) -> PathBuf {
        self.downloads_dir().join("Fluxo Music")
    }

    pub fn plugins_dir(&self) -> PathBuf {
        self.user_data.join("plugins")
    }

    pub fn logs_dir(&self) -> PathBuf {
        self.user_data.join("logs")
    }
}
