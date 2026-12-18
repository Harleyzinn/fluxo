// Discord Rich Presence over Discord's local IPC (named pipe on Windows, Unix socket
// elsewhere). The protocol is tiny: an op code, a length and a JSON body per frame.

use crate::state::{AppState, DISCORD_CLIENT_ID};
use crate::util::*;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::sync::Mutex;
use std::time::{Duration, Instant};

trait Pipe: Read + Write + Send {}
impl<T: Read + Write + Send> Pipe for T {}

pub struct Discord {
    conn: Mutex<Option<Box<dyn Pipe>>>,
    status: Mutex<Value>,
    next_connect: Mutex<Option<Instant>>,
    last_request: Mutex<Option<(Value, String)>>,
    retry_scheduled: Mutex<bool>,
}

fn open_pipe() -> std::io::Result<Box<dyn Pipe>> {
    let mut last = std::io::Error::new(std::io::ErrorKind::NotFound, "Discord nao esta aberto");
    for i in 0..10 {
        #[cfg(windows)]
        {
            match std::fs::OpenOptions::new().read(true).write(true).open(format!(r"\\.\pipe\discord-ipc-{i}")) {
                Ok(f) => return Ok(Box::new(f)),
                Err(e) => last = e,
            }
        }
        #[cfg(unix)]
        {
            let base = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"]
                .iter()
                .find_map(|k| std::env::var(k).ok())
                .unwrap_or_else(|| "/tmp".into());
            match std::os::unix::net::UnixStream::connect(format!("{base}/discord-ipc-{i}")) {
                Ok(s) => {
                    let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
                    return Ok(Box::new(s));
                }
                Err(e) => last = e,
            }
        }
    }
    Err(last)
}

fn write_frame(pipe: &mut dyn Pipe, op: u32, body: &Value) -> std::io::Result<()> {
    let data = body.to_string();
    let mut frame = Vec::with_capacity(8 + data.len());
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&(data.len() as u32).to_le_bytes());
    frame.extend_from_slice(data.as_bytes());
    pipe.write_all(&frame)?;
    pipe.flush()
}

fn read_frame(pipe: &mut dyn Pipe) -> std::io::Result<(u32, Value)> {
    let mut head = [0u8; 8];
    pipe.read_exact(&mut head)?;
    let op = u32::from_le_bytes(head[0..4].try_into().unwrap());
    let len = u32::from_le_bytes(head[4..8].try_into().unwrap()) as usize;
    if len > 1 << 20 {
        return Err(std::io::Error::other("resposta do Discord grande demais"));
    }
    let mut body = vec![0u8; len];
    pipe.read_exact(&mut body)?;
    Ok((op, serde_json::from_slice(&body).unwrap_or(Value::Null)))
}

fn request(pipe: &mut dyn Pipe, cmd: &str, args: Value) -> Result<Value, String> {
    let nonce = random_hex(8);
    write_frame(pipe, 1, &json!({ "cmd": cmd, "args": args, "nonce": nonce })).map_err(|e| format!("connection: {e}"))?;
    loop {
        let (op, body) = read_frame(pipe).map_err(|e| format!("connection: {e}"))?;
        if op == 2 {
            return Err("connection closed".into());
        }
        if s(&body, "nonce") != nonce {
            continue;
        }
        if s(&body, "evt") == "ERROR" {
            return Err(body.pointer("/data/message").and_then(Value::as_str).unwrap_or("Discord recusou a atividade").to_string());
        }
        return Ok(body);
    }
}

fn trim_text(value: &str, fallback: &str) -> String {
    let text = value.trim();
    let text = if text.is_empty() { fallback } else { text };
    truncate(if text.is_empty() { "Fluxo Music" } else { text }, 128)
}

fn http_url(value: &str) -> String {
    let t = value.trim();
    if t.starts_with("http://") || t.starts_with("https://") { t.to_string() } else { String::new() }
}

fn youtube_url(value: &str) -> String {
    let u = http_url(value);
    let ok = url::Url::parse(&u).ok().and_then(|p| p.host_str().map(|h| {
        let h = h.trim_start_matches("www.").to_ascii_lowercase();
        h == "youtube.com" || h == "youtu.be" || h.ends_with(".youtube.com")
    })).unwrap_or(false);
    if ok { u } else { String::new() }
}

fn timestamp(v: Option<f64>) -> Option<u64> {
    v.filter(|t| t.is_finite() && *t > 0.0 && *t <= 2_147_483_647_000.0).map(|t| t.round() as u64)
}

impl Discord {
    pub fn new() -> Self {
        Discord {
            conn: Mutex::new(None),
            status: Mutex::new(json!({
                "clientId": DISCORD_CLIENT_ID, "state": "idle", "lastError": "", "buttonsSent": false,
                "buttonsAccepted": false, "lastButtons": [], "payloadMode": "sem botoes", "lastUpdatedAt": null
            })),
            next_connect: Mutex::new(None),
            last_request: Mutex::new(None),
            retry_scheduled: Mutex::new(false),
        }
    }

    pub fn status(&self) -> Value {
        self.status.lock().unwrap().clone()
    }

    fn set_status(&self, app: &AppState, patch: Value) {
        let snapshot = {
            let mut st = self.status.lock().unwrap();
            if let (Value::Object(target), Value::Object(p)) = (&mut *st, patch) {
                for (k, v) in p {
                    target.insert(k, v);
                }
                target.insert("clientId".into(), json!(DISCORD_CLIENT_ID));
                target.insert("lastUpdatedAt".into(), json!(iso_now()));
            }
            st.clone()
        };
        app.emit("discord-status-update", snapshot);
    }

    /// Connects if needed. Returns false while Discord is closed (then retries in 30 s).
    fn ensure(&self, app: &AppState) -> bool {
        if self.conn.lock().unwrap().is_some() {
            return true;
        }
        if let Some(at) = *self.next_connect.lock().unwrap() {
            if Instant::now() < at {
                return false;
            }
        }
        self.set_status(app, json!({ "state": "connecting", "lastError": "" }));
        let result = open_pipe().map_err(|e| e.to_string()).and_then(|mut pipe| {
            write_frame(pipe.as_mut(), 0, &json!({ "v": 1, "client_id": DISCORD_CLIENT_ID })).map_err(|e| e.to_string())?;
            let (op, body) = read_frame(pipe.as_mut()).map_err(|e| e.to_string())?;
            if op == 1 && s(&body, "evt") == "READY" {
                Ok(pipe)
            } else {
                Err(body.get("message").and_then(Value::as_str).unwrap_or("Discord recusou a conexao").to_string())
            }
        });
        match result {
            Ok(pipe) => {
                *self.conn.lock().unwrap() = Some(pipe);
                *self.next_connect.lock().unwrap() = None;
                self.set_status(app, json!({ "state": "connected", "lastError": "" }));
                true
            }
            Err(error) => {
                *self.next_connect.lock().unwrap() = Some(Instant::now() + Duration::from_secs(30));
                self.set_status(app, json!({ "state": "error",
                    "lastError": format!("{error}. Abra o Discord desktop. O Fluxo tentara reconectar automaticamente.") }));
                false
            }
        }
    }

    fn send(&self, activity: Option<Value>) -> Result<(), String> {
        let mut guard = self.conn.lock().unwrap();
        let Some(pipe) = guard.as_mut() else { return Err("connection closed".into()) };
        let mut args = json!({ "pid": std::process::id() });
        if let Some(a) = activity {
            args["activity"] = a;
        }
        let result = request(pipe.as_mut(), "SET_ACTIVITY", args).map(|_| ());
        if let Err(e) = &result {
            if e.contains("connection") {
                *guard = None;
            }
        }
        result
    }

    fn schedule_retry(app: std::sync::Arc<AppState>) {
        {
            let mut scheduled = app.discord.retry_scheduled.lock().unwrap();
            if *scheduled {
                return;
            }
            *scheduled = true;
        }
        tauri::async_runtime::spawn(async move {
            let wait = app.discord.next_connect.lock().unwrap().map(|at| at.saturating_duration_since(Instant::now())).unwrap_or_default();
            tokio::time::sleep(wait.max(Duration::from_secs(7))).await;
            *app.discord.retry_scheduled.lock().unwrap() = false;
            let pending = app.discord.last_request.lock().unwrap().clone();
            if let Some((track, state)) = pending {
                let a = app.clone();
                let _ = tokio::task::spawn_blocking(move || Discord::update(a, track, state)).await;
            }
        });
    }

    /// Mirrors the Electron flow: try "Listening" with cover and button, then drop the
    /// parts Discord rejects.
    pub fn update(app: std::sync::Arc<AppState>, track: Value, state: String) {
        if !track.is_object() {
            return;
        }
        let me = &app.discord;
        *me.last_request.lock().unwrap() = Some((track.clone(), state.clone()));
        if !me.ensure(&app) {
            Discord::schedule_retry(app.clone());
            return;
        }
        let paused = state == "paused";
        let title = trim_text(&s(&track, "title"), "Faixa desconhecida");
        let artist_raw = { let a = s(&track, "artist"); if a.is_empty() { s(&track, "author") } else { a } };
        let artist = trim_text(&artist_raw, "Artista desconhecido");
        let cover = http_url(&{ let t = s(&track, "thumbnail"); if t.is_empty() { s(&track, "image") } else { t } });
        let yt = youtube_url(&{ let y = s(&track, "youtubeUrl"); if y.is_empty() { s(&track, "url") } else { y } });
        let progress = truncate(s(&track, "progressText").trim(), 64);
        let buttons: Vec<Value> = if yt.is_empty() { vec![] } else { vec![json!({ "label": "Ouvir no YouTube", "url": yt })] };

        let mut timestamps = json!({});
        if !paused {
            let started = track.get("startedAt").and_then(Value::as_f64).or(Some(now_ms() as f64));
            if let Some(t) = timestamp(started) {
                timestamps["start"] = json!(t);
            }
            let ends = track.get("endsAt").or_else(|| track.get("endTimestamp")).and_then(Value::as_f64);
            if let Some(t) = timestamp(ends.filter(|e| *e > now_ms() as f64)) {
                timestamps["end"] = json!(t);
            }
        }
        let build = |with_cover: bool, with_buttons: bool| {
            let mut assets = json!({ "small_text": if paused { "Pausado" } else { "Tocando" } });
            if with_cover && !cover.is_empty() {
                assets["large_image"] = json!(cover);
                assets["large_text"] = json!(trim_text(&if progress.is_empty() { artist.clone() } else { format!("{title} - {progress}") }, &artist));
            }
            let mut activity = json!({
                "type": 2, "name": "Fluxo Music",
                "details": trim_text(&if paused { format!("Pausado: {title}") } else { title.clone() }, "Fluxo Music"),
                "state": trim_text(&if progress.is_empty() { artist.clone() } else { format!("{progress} - {artist}") }, &artist),
                "assets": assets, "instance": false
            });
            if timestamps.as_object().map(|o| !o.is_empty()).unwrap_or(false) {
                activity["timestamps"] = timestamps.clone();
            }
            if with_buttons && !buttons.is_empty() {
                activity["buttons"] = json!(buttons);
            }
            activity
        };
        me.set_status(&app, json!({ "state": "updating", "lastError": "", "buttonsSent": !buttons.is_empty(),
            "buttonsAccepted": false, "lastButtons": buttons,
            "payloadMode": if buttons.is_empty() { "ouvindo / sem botoes" } else { "ouvindo / YouTube" } }));

        let has_buttons = !buttons.is_empty();
        let has_cover = !cover.is_empty();
        let mut attempts: Vec<(bool, bool, &str, &str)> = vec![(true, true, if has_buttons { "ouvindo / YouTube" } else { "ouvindo / sem botoes" }, "")];
        if has_cover {
            attempts.push((false, true, if has_buttons { "ouvindo / YouTube sem thumb" } else { "ouvindo / sem thumb" },
                "Thumbnail externa rejeitada pelo Discord; atividade enviada sem capa."));
        }
        if has_buttons {
            attempts.push((true, false, "ouvindo / sem botao", "Botao do YouTube rejeitado pelo Discord; atividade enviada sem botao."));
            if has_cover {
                attempts.push((false, false, "ouvindo / sem botao sem thumb", "Botao e thumbnail foram rejeitados pelo Discord; atividade enviada sem ambos."));
            }
        }
        let mut last_error = String::new();
        for (with_cover, with_buttons, mode, warning) in attempts {
            match me.send(Some(build(with_cover, with_buttons))) {
                Ok(()) => {
                    let accepted = with_buttons && has_buttons;
                    me.set_status(&app, json!({ "state": "active", "lastError": warning, "buttonsSent": has_buttons,
                        "buttonsAccepted": accepted, "lastButtons": if accepted { json!(buttons) } else { json!([]) }, "payloadMode": mode }));
                    return;
                }
                Err(e) => {
                    let lost = e.contains("connection");
                    last_error = e;
                    if lost {
                        break;
                    }
                }
            }
        }
        if me.conn.lock().unwrap().is_none() {
            Discord::schedule_retry(app.clone());
        }
        me.set_status(&app, json!({ "state": "error", "lastError": last_error }));
    }

    pub fn clear(app: &AppState) {
        let me = &app.discord;
        *me.last_request.lock().unwrap() = None;
        if me.conn.lock().unwrap().is_none() && !me.ensure(app) {
            return;
        }
        match me.send(None) {
            Ok(()) => me.set_status(app, json!({ "state": "connected", "lastError": "", "buttonsSent": false,
                "buttonsAccepted": false, "lastButtons": [], "payloadMode": "sem botoes" })),
            Err(e) => me.set_status(app, json!({ "state": "error", "lastError": e })),
        }
    }

    pub fn reset(app: &AppState) {
        let me = &app.discord;
        *me.next_connect.lock().unwrap() = None;
        *me.last_request.lock().unwrap() = None;
        if me.conn.lock().unwrap().is_some() {
            let _ = me.send(None);
        }
        *me.conn.lock().unwrap() = None;
        me.set_status(app, json!({ "state": "idle", "lastError": "", "buttonsSent": false,
            "buttonsAccepted": false, "lastButtons": [], "payloadMode": "sem botoes" }));
    }
}
