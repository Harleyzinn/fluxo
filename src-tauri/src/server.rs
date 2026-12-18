// The two local HTTP servers:
//  * control server on 127.0.0.1 (stream proxy, local files, OBS panel, Stream Deck actions);
//  * phone remote on the local network, behind the pairing key shown in the QR code.

use crate::state::AppState;
use crate::util::*;
use axum::body::Body;
use axum::extract::{ConnectInfo, Path, Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{any, get, post};
use axum::{Json, Router};
use futures_util::TryStreamExt;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tower::ServiceExt;

type Shared = Arc<AppState>;

const REMOTE_HTML: &str = include_str!("../assets/remote/remote.html");
const REMOTE_JS: &str = include_str!("../assets/remote/remote.js");
const OBS_HTML: &str = include_str!("../assets/remote/obs.html");
const OBS_JS: &str = include_str!("../assets/remote/obs.js");
const PAGE_CSP: &str = include_str!("../assets/remote/csp.txt");
const STREAMDECK_ACTIONS: [&str; 11] = ["play-pause", "next", "prev", "vol-up", "vol-down", "toggle-video", "fullscreen", "party", "mini", "focus", "ambient"];

fn cors(headers: &mut HeaderMap) {
    headers.insert("access-control-allow-origin", HeaderValue::from_static("*"));
    headers.insert("access-control-allow-methods", HeaderValue::from_static("GET, HEAD, OPTIONS"));
    headers.insert("access-control-allow-headers", HeaderValue::from_static("Range, Accept, Content-Type"));
    headers.insert(
        "access-control-expose-headers",
        HeaderValue::from_static("Accept-Ranges, Content-Encoding, Content-Length, Content-Range, Content-Type"),
    );
    headers.insert("cross-origin-resource-policy", HeaderValue::from_static("cross-origin"));
}

fn page(kind: &'static str, body: &'static str) -> Response {
    let mut res = body.into_response();
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static(kind));
    h.insert("content-security-policy", HeaderValue::from_static(PAGE_CSP.trim()));
    h.insert("x-content-type-options", HeaderValue::from_static("nosniff"));
    h.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

fn is_cross_site(headers: &HeaderMap) -> bool {
    let site = headers.get("sec-fetch-site").and_then(|v| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
    if site == "cross-site" || site == "same-site" {
        return true;
    }
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()).unwrap_or("").trim();
    if origin.is_empty() || origin == "null" || origin.starts_with("file://") {
        return false;
    }
    match url::Url::parse(origin) {
        Ok(u) => {
            let host = match u.port() {
                Some(p) => format!("{}:{p}", u.host_str().unwrap_or("")),
                None => u.host_str().unwrap_or("").to_string(),
            };
            !is_local_control_host(&host)
        }
        Err(_) => true,
    }
}

/// Only 127.0.0.1 listens, but any web page can still send requests to it: refuse other
/// Host names (DNS rebinding) and requests a site issues from its own page. /stream and
/// /local feed the app's own player (another origin) and are guarded by their random token.
async fn guard(req: Request, next: Next) -> Response {
    let host = req.headers().get(header::HOST).and_then(|v| v.to_str().ok()).unwrap_or("");
    if !is_local_control_host(host) {
        return (StatusCode::FORBIDDEN, Json(json!({ "ok": false, "error": "host not allowed" }))).into_response();
    }
    let path = req.uri().path();
    let media = path.starts_with("/stream/") || path.starts_with("/local/") || path.starts_with("/hls/");
    if !media && is_cross_site(req.headers()) {
        return (StatusCode::FORBIDDEN, Json(json!({ "ok": false, "error": "cross-site request blocked" }))).into_response();
    }
    next.run(req).await
}

async fn root() -> Json<Value> {
    Json(json!({ "app": "Fluxo Music", "version": env!("CARGO_PKG_VERSION"), "status": "online",
        "endpoints": ["/status", "/streamdeck", "/action/:action", "/plugins"] }))
}

async fn status(State(state): State<Shared>) -> Json<Value> {
    let now_playing = state.now_playing.lock().unwrap().clone();
    let discord = state.discord.status();
    let server = state.control_server.lock().unwrap().clone();
    Json(json!({ "nowPlaying": now_playing, "discord": discord, "server": server }))
}

fn public_state(state: &AppState) -> Value {
    let mut out = state.public_state.lock().unwrap().clone();
    let progress = state.now_playing.lock().unwrap().get("progressPercent").and_then(Value::as_f64).unwrap_or(0.0);
    out["progressPercent"] = json!(progress);
    out
}

async fn obs_state(State(state): State<Shared>) -> Response {
    let mut res = Json(public_state(&state)).into_response();
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

async fn action(State(state): State<Shared>, Path(name): Path<String>, Query(query): Query<HashMap<String, String>>, body: Option<Json<Value>>) -> Json<Value> {
    let mut payload = json!(query);
    if let Some(Json(Value::Object(extra))) = body {
        for (k, v) in extra {
            payload[k] = v;
        }
    }
    let ok = state.send_remote_action(&name, payload);
    Json(json!({ "ok": ok, "action": name }))
}

async fn plugins(State(state): State<Shared>) -> Json<Value> {
    Json(crate::library::scan_plugins(&state))
}

async fn streamdeck(State(state): State<Shared>) -> Response {
    let base = state.control_url();
    let links: String = STREAMDECK_ACTIONS.iter().map(|a| format!("<a href=\"{base}/action/{a}\">{a}</a>")).collect();
    let html = format!(
        "<!doctype html>\n<html><head><meta charset=\"utf-8\"><title>Fluxo Stream Deck</title>\n<style>body{{font-family:Segoe UI,Arial;background:#07080d;color:#f4f7fb;padding:22px}}a{{display:inline-block;margin:8px;padding:12px 16px;border:1px solid #00ffcc;color:#00ffcc;text-decoration:none;border-radius:8px}}code{{color:#ff4f8b}}</style></head>\n<body><h2>Fluxo Music - Stream Deck Bridge</h2>\n<p>Use a acao <code>Open URL</code> do Stream Deck apontando para estes links locais.</p>\n{links}\n</body></html>"
    );
    ([(header::CONTENT_TYPE, "text/html; charset=utf-8")], html).into_response()
}

fn upstream_range(url: &str, range: Option<&str>) -> Option<String> {
    let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_ascii_lowercase)).unwrap_or_default();
    let range = range.map(str::to_string);
    if !(host == "googlevideo.com" || host.ends_with(".googlevideo.com")) {
        return range;
    }
    // Googlevideo rejects open-ended ranges on some clients; the browser asks for the next part as needed.
    let raw = range.clone().unwrap_or_else(|| "bytes=0-".into());
    let Some(spec) = raw.strip_prefix("bytes=") else { return range };
    let Some((start, end)) = spec.split_once('-') else { return range };
    let Ok(start) = start.parse::<u64>() else { return range };
    let chunk_end = start + crate::state::STREAM_CHUNK_BYTES - 1;
    let end = if end.is_empty() { chunk_end } else { end.parse::<u64>().map(|e| e.min(chunk_end)).unwrap_or(chunk_end) };
    Some(format!("bytes={start}-{end}"))
}

async fn stream_proxy(State(state): State<Shared>, Path(token): Path<String>, method: Method, headers: HeaderMap) -> Response {
    let mut out_headers = HeaderMap::new();
    cors(&mut out_headers);
    if method == Method::OPTIONS {
        return (StatusCode::NO_CONTENT, out_headers).into_response();
    }
    let entry = {
        let mut entries = state.proxy_entries.lock().unwrap();
        entries.retain(|_, e| e.touched.elapsed() < Duration::from_millis(crate::state::STREAM_PROXY_TTL_MS));
        entries.get_mut(&token).map(|e| {
            e.touched = Instant::now();
            (e.url.clone(), e.target.clone(), e.quality.clone())
        })
    };
    let Some((url, target, quality)) = entry else {
        return (StatusCode::GONE, out_headers, "Fluxo stream expirado. Tente tocar a musica de novo.").into_response();
    };
    let range = upstream_range(&url, headers.get(header::RANGE).and_then(|v| v.to_str().ok()));
    let accept = headers.get(header::ACCEPT).and_then(|v| v.to_str().ok()).unwrap_or("*/*").to_string();
    let mut req = if method == Method::HEAD { state.http.head(&url) } else { state.http.get(&url) };
    req = req.header("User-Agent", "Mozilla/5.0").header("Accept", accept);
    if let Some(r) = range {
        req = req.header("Range", r);
    }
    let upstream = match tokio::time::timeout(Duration::from_secs(15), req.send()).await {
        Ok(Ok(res)) => res,
        _ => return (StatusCode::BAD_GATEWAY, out_headers, "Falha ao abrir stream no proxy local.").into_response(),
    };
    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    for name in ["accept-ranges", "content-length", "content-range", "content-type", "last-modified"] {
        if let Some(v) = upstream.headers().get(name) {
            if let Ok(value) = HeaderValue::from_bytes(v.as_bytes()) {
                out_headers.insert(name, value);
            }
        }
    }
    out_headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=240"));
    if method == Method::HEAD {
        return (status, out_headers).into_response();
    }
    if !upstream.status().is_success() {
        crate::media::forget_stream(&state, &target, &quality);
        let code = upstream.status().as_u16();
        let body = upstream.text().await.unwrap_or_default();
        out_headers.remove("content-length");
        let body = if body.is_empty() { format!("Falha no upstream do stream ({code}).") } else { body };
        return (status, out_headers, body).into_response();
    }
    let stream = upstream.bytes_stream().map_err(std::io::Error::other);
    (status, out_headers, Body::from_stream(stream)).into_response()
}

async fn hls_proxy(State(state): State<Shared>, Path((session, item)): Path<(String, String)>, method: Method, headers: HeaderMap) -> Response {
    let mut out_headers = HeaderMap::new();
    cors(&mut out_headers);
    if method == Method::OPTIONS {
        return (StatusCode::NO_CONTENT, out_headers).into_response();
    }
    let known = {
        let mut sessions = state.hls_sessions.lock().unwrap();
        match sessions.get_mut(&session) {
            Some(t) if t.elapsed() < Duration::from_millis(crate::state::STREAM_PROXY_TTL_MS) => {
                *t = Instant::now();
                true
            }
            _ => false,
        }
    };
    if !known {
        return (StatusCode::GONE, out_headers, "Fluxo stream expirado. Tente tocar a musica de novo.").into_response();
    }
    let Some(url) = crate::media::hls_decode(&item).filter(|u| crate::media::is_youtube_media_host(u)) else {
        return (StatusCode::BAD_REQUEST, out_headers).into_response();
    };
    let mut req = if method == Method::HEAD { state.http.head(&url) } else { state.http.get(&url) };
    req = req.header("User-Agent", "Mozilla/5.0");
    if let Some(r) = headers.get(header::RANGE).and_then(|v| v.to_str().ok()) {
        req = req.header("Range", r);
    }
    let upstream = match tokio::time::timeout(Duration::from_secs(20), req.send()).await {
        Ok(Ok(res)) => res,
        _ => return (StatusCode::BAD_GATEWAY, out_headers, "Falha ao abrir o video no proxy local.").into_response(),
    };
    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let kind = upstream.headers().get(header::CONTENT_TYPE).and_then(|v| v.to_str().ok()).unwrap_or("").to_ascii_lowercase();
    let playlist = kind.contains("mpegurl") || item.ends_with(".m3u8");
    out_headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    if playlist && method == Method::GET && upstream.status().is_success() {
        let text = upstream.text().await.unwrap_or_default();
        let body = crate::media::rewrite_hls(&text, &url, &state.control_url(), &session);
        out_headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/vnd.apple.mpegurl"));
        return (status, out_headers, body).into_response();
    }
    for name in ["accept-ranges", "content-length", "content-range", "content-type"] {
        if let Some(v) = upstream.headers().get(name) {
            if let Ok(value) = HeaderValue::from_bytes(v.as_bytes()) {
                out_headers.insert(name, value);
            }
        }
    }
    if method == Method::HEAD {
        return (status, out_headers).into_response();
    }
    let stream = upstream.bytes_stream().map_err(std::io::Error::other);
    (status, out_headers, Body::from_stream(stream)).into_response()
}

async fn local_file(State(state): State<Shared>, Path(token): Path<String>, req: Request) -> Response {
    let mut extra = HeaderMap::new();
    cors(&mut extra);
    let method = req.method().clone();
    if method == Method::OPTIONS {
        return (StatusCode::NO_CONTENT, extra).into_response();
    }
    if method != Method::GET && method != Method::HEAD {
        return StatusCode::METHOD_NOT_ALLOWED.into_response();
    }
    let path = state.local_tokens.lock().unwrap().get(&token).cloned();
    let Some(path) = path else { return StatusCode::NOT_FOUND.into_response() };
    match tower_http::services::ServeFile::new(path).oneshot(req).await {
        Ok(res) => {
            let (mut parts, body) = res.into_parts();
            parts.headers.extend(extra);
            Response::from_parts(parts, Body::new(body))
        }
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

pub async fn start_control_server(state: Shared) {
    let app = Router::new()
        .route("/", get(root))
        .route("/status", get(status))
        .route("/stream/:token", any(stream_proxy))
        .route("/local/:token", any(local_file))
        .route("/hls/:session/:item", any(hls_proxy))
        .route("/action/:action", any(action))
        .route("/plugins", get(plugins))
        .route("/obs", get(|| async { page("text/html; charset=utf-8", OBS_HTML) }))
        .route("/obs.js", get(|| async { page("application/javascript; charset=utf-8", OBS_JS) }))
        .route("/obs/state", get(obs_state))
        .route("/streamdeck", get(streamdeck))
        .layer(middleware::from_fn(guard))
        .with_state(state.clone());

    let mut last_error = String::new();
    for port in 38995u16..=39003 {
        match tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
            Ok(listener) => {
                *state.control_server.lock().unwrap() =
                    json!({ "enabled": true, "host": "127.0.0.1", "port": port, "url": format!("http://127.0.0.1:{port}"), "lastError": "" });
                tokio::spawn(async move {
                    let _ = axum::serve(listener, app).await;
                });
                return;
            }
            Err(e) => last_error = e.to_string(),
        }
    }
    *state.control_server.lock().unwrap() = json!({ "enabled": false, "host": "127.0.0.1", "port": null, "url": "", "lastError": last_error });
}

// ---------------------------------------------------------------- phone remote

#[derive(Default)]
pub struct PhoneRemote {
    pub key: String,
    pub url: String,
    pub error: String,
    pub shutdown: Option<tokio::sync::oneshot::Sender<()>>,
    pub failures: Arc<std::sync::Mutex<HashMap<String, (u32, Option<Instant>)>>>,
}

const PHONE_ACTIONS: [&str; 5] = ["play-pause", "next", "prev", "vol-up", "vol-down"];

fn lan_address() -> String {
    let Ok(list) = local_ip_address::list_afinet_netifas() else { return String::new() };
    let ips: Vec<String> = list
        .into_iter()
        .filter_map(|(_, ip)| match ip {
            std::net::IpAddr::V4(v4) if !v4.is_loopback() && !v4.is_link_local() => Some(v4.to_string()),
            _ => None,
        })
        .collect();
    // Prefer home-network ranges over VPN or virtual adapters.
    let pick = |f: &dyn Fn(&str) -> bool| ips.iter().find(|ip| f(ip)).cloned();
    pick(&|ip| ip.starts_with("192.168."))
        .or_else(|| pick(&|ip| ip.starts_with("10.")))
        .or_else(|| pick(&|ip| ip.starts_with("172.") && ip.split('.').nth(1).and_then(|p| p.parse::<u8>().ok()).map(|n| (16..=31).contains(&n)).unwrap_or(false)))
        .or_else(|| ips.first().cloned())
        .unwrap_or_default()
}

fn load_key(state: &AppState, renew: bool) -> String {
    let path = state.user_data.join("phone-remote.json");
    if !renew {
        if let Some(key) = std::fs::read_to_string(&path).ok().and_then(|t| serde_json::from_str::<Value>(&t).ok()).map(|v| s(&v, "key")) {
            if key.len() == 48 && key.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()) {
                return key;
            }
        }
    }
    let key = random_hex(24);
    let _ = std::fs::create_dir_all(&state.user_data);
    let _ = std::fs::write(&path, json!({ "key": key }).to_string());
    key
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[derive(Clone)]
struct PhoneCtx {
    state: Shared,
    key: Arc<String>,
    failures: Arc<std::sync::Mutex<HashMap<String, (u32, Option<Instant>)>>>,
}

async fn phone_guard(State(ctx): State<PhoneCtx>, ConnectInfo(addr): ConnectInfo<SocketAddr>, req: Request, next: Next) -> Response {
    let ip = addr.ip().to_string();
    {
        let failures = ctx.failures.lock().unwrap();
        if let Some((_, Some(until))) = failures.get(&ip) {
            if Instant::now() < *until {
                return (StatusCode::TOO_MANY_REQUESTS, Json(json!({ "ok": false }))).into_response();
            }
        }
    }
    let given = req.headers().get("x-fluxo-key").and_then(|v| v.to_str().ok()).unwrap_or("");
    if !constant_time_eq(given.as_bytes(), ctx.key.as_bytes()) {
        let mut failures = ctx.failures.lock().unwrap();
        let entry = failures.entry(ip).or_insert((0, None));
        entry.0 += 1;
        if entry.0 >= 10 {
            *entry = (0, Some(Instant::now() + Duration::from_secs(60)));
        }
        return (StatusCode::UNAUTHORIZED, Json(json!({ "ok": false }))).into_response();
    }
    let mut res = next.run(req).await;
    res.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    res
}

async fn phone_state(State(ctx): State<PhoneCtx>) -> Json<Value> {
    Json(public_state(&ctx.state))
}

async fn phone_action(State(ctx): State<PhoneCtx>, Path(name): Path<String>) -> Response {
    if !PHONE_ACTIONS.contains(&name.as_str()) {
        return (StatusCode::BAD_REQUEST, Json(json!({ "ok": false }))).into_response();
    }
    Json(json!({ "ok": ctx.state.send_remote_action(&name, json!({})) })).into_response()
}

fn phone_info(remote: &PhoneRemote) -> Value {
    json!({ "enabled": remote.shutdown.is_some(), "url": remote.url, "error": remote.error, "address": lan_address() })
}

pub async fn phone_remote_info(state: &AppState) -> Value {
    let remote = state.phone.lock().await;
    let mut info = phone_info(&remote);
    if remote.shutdown.is_some() && !remote.url.is_empty() {
        match qrcode::QrCode::with_error_correction_level(remote.url.as_bytes(), qrcode::EcLevel::M) {
            Ok(code) => {
                let svg = code.render::<qrcode::render::svg::Color>().quiet_zone(true).module_dimensions(4, 4).build();
                // The page accepts only a bare <svg> document.
                let svg = svg.find("<svg").map(|i| svg[i..].to_string()).unwrap_or(svg);
                info["qrSvg"] = json!(svg);
            }
            Err(e) => info["error"] = json!(format!("QR indisponivel: {e}")),
        }
    }
    info
}

pub async fn set_phone_remote(state: Shared, enabled: bool, renew: bool) -> Value {
    {
        let mut remote = state.phone.lock().await;
        if let Some(stop) = remote.shutdown.take() {
            let _ = stop.send(());
        }
        remote.url.clear();
        remote.error.clear();
        if enabled {
            remote.key = load_key(&state, renew);
            let address = lan_address();
            if address.is_empty() {
                remote.error = "O PC nao esta em nenhuma rede local. Conecte no Wi-Fi ou no cabo e tente de novo.".into();
            } else {
                let ctx = PhoneCtx { state: state.clone(), key: Arc::new(remote.key.clone()), failures: remote.failures.clone() };
                let api = Router::new()
                    .route("/state", get(phone_state))
                    .route("/action/:action", post(phone_action))
                    .layer(middleware::from_fn_with_state(ctx.clone(), phone_guard))
                    .with_state(ctx);
                let app = Router::new()
                    .route("/", get(|| async { page("text/html; charset=utf-8", REMOTE_HTML) }))
                    .route("/remote.js", get(|| async { page("application/javascript; charset=utf-8", REMOTE_JS) }))
                    .nest("/api", api)
                    .fallback(|| async { StatusCode::NOT_FOUND });
                let mut bound = None;
                let mut last_error = String::new();
                for port in 38990u16..=38994 {
                    match tokio::net::TcpListener::bind(("0.0.0.0", port)).await {
                        Ok(l) => {
                            bound = Some((l, port));
                            break;
                        }
                        Err(e) => last_error = e.to_string(),
                    }
                }
                match bound {
                    Some((listener, port)) => {
                        let (tx, rx) = tokio::sync::oneshot::channel::<()>();
                        tokio::spawn(async move {
                            let _ = axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
                                .with_graceful_shutdown(async move {
                                    let _ = rx.await;
                                })
                                .await;
                        });
                        remote.shutdown = Some(tx);
                        remote.url = format!("http://{address}:{port}/?k={}", remote.key);
                    }
                    None => remote.error = format!("Nao foi possivel abrir o controle remoto: {last_error}"),
                }
            }
        }
    }
    phone_remote_info(&state).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranges_are_capped_for_googlevideo() {
        let url = "https://rr1---sn-x.googlevideo.com/videoplayback?x=1";
        assert_eq!(upstream_range(url, None).as_deref(), Some("bytes=0-1048575"));
        assert_eq!(upstream_range(url, Some("bytes=10-20")).as_deref(), Some("bytes=10-20"));
        assert_eq!(upstream_range("https://cf-media.sndcdn.com/a.mp3", Some("bytes=5-")).as_deref(), Some("bytes=5-"));
    }

    #[test]
    fn cross_site_detection() {
        let mut h = HeaderMap::new();
        h.insert("sec-fetch-site", HeaderValue::from_static("cross-site"));
        assert!(is_cross_site(&h));
        let mut h = HeaderMap::new();
        h.insert(header::ORIGIN, HeaderValue::from_static("http://127.0.0.1:38995"));
        assert!(!is_cross_site(&h));
    }
}

#[cfg(test)]
mod online {
    use super::*;

    #[tokio::test]
    #[ignore]
    async fn online_proxy_and_local_files() {
        let tmp = std::env::temp_dir().join("fluxo-proxy-test");
        let state = Arc::new(AppState::new(None, tmp.clone()));
        start_control_server(state.clone()).await;
        let base = state.control_url();
        assert!(base.starts_with("http://127.0.0.1:"));
        let client = reqwest::Client::new();

        let url = crate::media::proxy_url(&state, "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3", "x", "audio");
        assert!(url.starts_with(&base));
        let res = client.get(&url).header("Range", "bytes=0-99").header("Sec-Fetch-Site", "cross-site").send().await.unwrap();
        println!("proxy status={} type={:?} cors={:?}", res.status(), res.headers().get("content-type"), res.headers().get("access-control-allow-origin"));
        assert_eq!(res.status().as_u16(), 206);
        assert_eq!(res.bytes().await.unwrap().len(), 100);

        let gone = client.get(format!("{base}/stream/nope")).send().await.unwrap();
        assert_eq!(gone.status().as_u16(), 410);
        let blocked = client.get(format!("{base}/status")).header("Origin", "https://evil.example").send().await.unwrap();
        assert_eq!(blocked.status().as_u16(), 403);
        let obs = client.get(format!("{base}/obs")).send().await.unwrap();
        assert!(obs.headers().get("content-security-policy").is_some());

        let file = tmp.join("song.mp3");
        std::fs::create_dir_all(&tmp).unwrap();
        std::fs::write(&file, vec![7u8; 5000]).unwrap();
        state.local_tokens.lock().unwrap().insert("tok".into(), file);
        let local = client.get(format!("{base}/local/tok")).header("Range", "bytes=10-19").send().await.unwrap();
        println!("local status={} cors={:?}", local.status(), local.headers().get("access-control-allow-origin"));
        assert_eq!(local.status().as_u16(), 206);
        assert_eq!(local.bytes().await.unwrap().len(), 10);
    }
}
