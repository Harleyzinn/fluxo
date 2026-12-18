// Small helpers shared by the media, server and desktop modules.
// Most of them mirror a function of the old Electron main.js with the same name.

use rand::RngCore;
use regex::Regex;
use serde_json::Value;
use std::sync::LazyLock;
use unicode_normalization::UnicodeNormalization;
use url::Url;

pub static VIDEO_ID_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9_-]{11}$").unwrap());
static FIRST_URL_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?i)https?://[^\s<>"']+"#).unwrap());
static TRAILING_PUNCT_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"[)\],.;]+$").unwrap());
static YTSEARCH_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^ytsearch\d*:(.+)$").unwrap());

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn iso_now() -> String {
    chrono::Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

pub fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    hex::encode(buf)
}

/// String value of a JSON field, or "" when missing / not a string or number.
pub fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(t)) => t.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

pub fn value_str(v: &Value) -> String {
    match v {
        Value::String(t) => t.clone(),
        Value::Number(n) => n.to_string(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

pub fn truncate(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

pub fn extract_first_http_url(input: &str) -> String {
    let raw = input.trim();
    let found = FIRST_URL_RE.find(raw).map(|m| m.as_str()).unwrap_or(raw);
    TRAILING_PUNCT_RE.replace(found, "").to_string()
}

pub fn parsed_media_url(input: &str) -> Option<Url> {
    Url::parse(&extract_first_http_url(input)).ok()
}

fn bare_host(host: &str) -> String {
    host.trim_start_matches("www.").to_ascii_lowercase()
}

pub fn is_youtube_host(host: &str) -> bool {
    let h = bare_host(host);
    h == "youtu.be"
        || h == "youtube.com"
        || h.ends_with(".youtube.com")
        || h == "youtube-nocookie.com"
        || h.ends_with(".youtube-nocookie.com")
}

pub fn is_soundcloud_host(host: &str) -> bool {
    let h = bare_host(host);
    ["soundcloud.com", "on.soundcloud.com", "snd.sc", "soundcloud.app.goo.gl"]
        .iter()
        .any(|d| h == *d || h.ends_with(&format!(".{d}")))
}

pub fn is_soundcloud_short_host(host: &str) -> bool {
    let h = bare_host(host);
    ["on.soundcloud.com", "snd.sc", "soundcloud.app.goo.gl"]
        .iter()
        .any(|d| h == *d || h.ends_with(&format!(".{d}")))
}

pub fn normalize_youtube_target(input: &str) -> String {
    let raw = extract_first_http_url(input);
    if raw.is_empty() {
        return String::new();
    }
    let lower = raw.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        return raw;
    }
    if VIDEO_ID_RE.is_match(&raw) {
        return format!("https://www.youtube.com/watch?v={raw}");
    }
    format!("ytsearch1:{raw}")
}

pub fn is_direct_youtube_target(input: &str) -> bool {
    let raw = extract_first_http_url(input);
    match Url::parse(&raw) {
        Ok(u) => u.host_str().map(is_youtube_host).unwrap_or(false),
        Err(_) => VIDEO_ID_RE.is_match(&raw),
    }
}

pub fn is_direct_soundcloud_target(input: &str) -> bool {
    parsed_media_url(input)
        .and_then(|u| u.host_str().map(is_soundcloud_host))
        .unwrap_or(false)
}

pub fn youtube_video_id(input: &str) -> String {
    let raw = extract_first_http_url(input);
    if VIDEO_ID_RE.is_match(&raw) {
        return raw;
    }
    let Ok(url) = Url::parse(&raw) else { return String::new() };
    let Some(host) = url.host_str() else { return String::new() };
    if !is_youtube_host(host) {
        return String::new();
    }
    if bare_host(host) == "youtu.be" {
        return url.path_segments().and_then(|mut s| s.next()).unwrap_or("").to_string();
    }
    if let Some((_, v)) = url.query_pairs().find(|(k, _)| k == "v") {
        return v.to_string();
    }
    static PATH_RE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)/(?:embed|shorts|live)/([a-zA-Z0-9_-]{11})").unwrap());
    PATH_RE
        .captures(url.path())
        .map(|c| c[1].to_string())
        .unwrap_or_default()
}

pub fn is_youtube_collection_target(input: &str) -> bool {
    let Some(url) = parsed_media_url(input) else { return false };
    if !url.host_str().map(is_youtube_host).unwrap_or(false) {
        return false;
    }
    let path = url.path().trim_end_matches('/').to_ascii_lowercase();
    url.query_pairs().any(|(k, v)| k == "list" && !v.is_empty()) || path == "/playlist" || path == "/mix"
}

pub fn sanitize_file_name(name: &str, fallback: &str) -> String {
    let source = if name.trim().is_empty() { fallback } else { name };
    let cleaned: String = source
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
        .collect();
    let collapsed = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut safe: String = collapsed.chars().take(140).collect();
    safe = safe.trim_matches(|c: char| c == '.' || c.is_whitespace()).to_string();
    static RESERVED: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$").unwrap());
    if RESERVED.is_match(&safe) {
        safe = format!("_{safe}");
    }
    if safe.is_empty() {
        fallback.to_string()
    } else {
        safe
    }
}

/// yt-dlp reads the output path as a template: a literal % must be doubled.
pub fn escape_ytdlp_template(value: &str) -> String {
    value.replace('%', "%%")
}

pub fn format_seconds_label(seconds: f64) -> String {
    let total = if seconds.is_finite() && seconds > 0.0 { seconds.floor() as u64 } else { 0 };
    format!("{}:{:02}", total / 60, total % 60)
}

pub fn track_target_from_payload(track: &Value) -> String {
    if track.is_null() {
        return String::new();
    }
    if let Value::String(t) = track {
        return normalize_youtube_target(t);
    }
    let url = s(track, "url").trim().to_string();
    let is_spotify = |v: &str| {
        let l = v.to_ascii_lowercase();
        l.contains("spotify.com") || l.contains("spotify.link")
    };
    if !url.is_empty() && !is_spotify(&url) {
        return normalize_youtube_target(&url);
    }
    let video_id = s(track, "videoId");
    if !video_id.is_empty() {
        return normalize_youtube_target(&video_id);
    }
    let id = s(track, "id").trim().to_string();
    if !s(track, "soundcloudId").is_empty() || id.to_ascii_lowercase().starts_with("soundcloud:") {
        return normalize_youtube_target(if url.is_empty() { &id } else { &url });
    }
    let lower_id = id.to_ascii_lowercase();
    if VIDEO_ID_RE.is_match(&id) || lower_id.starts_with("http://") || lower_id.starts_with("https://") {
        return normalize_youtube_target(&id);
    }
    let query = s(track, "query");
    let title = s(track, "title");
    let pick = |opts: &[&String]| opts.iter().find(|v| !v.is_empty()).map(|v| v.to_string()).unwrap_or_default();
    if lower_id.starts_with("ghost_") || lower_id.starts_with("spotify:") || is_spotify(&url) {
        return normalize_youtube_target(&pick(&[&query, &title]));
    }
    normalize_youtube_target(&pick(&[&query, &title, &id]))
}

pub fn strip_ytsearch_prefix(target: &str) -> String {
    YTSEARCH_RE
        .captures(target)
        .map(|c| c[1].trim().to_string())
        .unwrap_or_default()
}

pub fn normalize_lookup_text(value: &str) -> String {
    let folded: String = value
        .nfd()
        .filter(|c| !('\u{0300}'..='\u{036f}').contains(c))
        .collect::<String>()
        .to_lowercase();
    let mut out = String::new();
    let mut last_space = true;
    for c in folded.chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
            last_space = false;
        } else if !last_space {
            out.push(' ');
            last_space = true;
        }
    }
    out.trim().to_string()
}

pub fn track_search_text(payload: &Value, primary_target: &str) -> String {
    if !payload.is_object() {
        let fallback = if primary_target.is_empty() { value_str(payload) } else { primary_target.to_string() };
        return strip_ytsearch_prefix(&fallback);
    }
    let first = |keys: &[&str]| keys.iter().map(|k| s(payload, k)).find(|v| !v.trim().is_empty()).unwrap_or_default();
    let title = first(&["title", "name", "query"]).trim().to_string();
    let query = s(payload, "query").trim().to_string();
    let artist_raw = first(&["artist", "author", "channel", "uploader"]).trim().to_string();
    static GENERIC_ARTIST: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"(?i)^(desconhecido|youtube|soundcloud|importado do spotify)$").unwrap());
    let artist = if GENERIC_ARTIST.is_match(&artist_raw) { String::new() } else { artist_raw };
    if !query.is_empty() && query != title {
        return query;
    }
    if !title.is_empty() && !artist.is_empty() && !normalize_lookup_text(&title).contains(&normalize_lookup_text(&artist)) {
        return format!("{artist} {title}").split_whitespace().collect::<Vec<_>>().join(" ");
    }
    if !title.is_empty() {
        return title;
    }
    if !query.is_empty() {
        return query;
    }
    strip_ytsearch_prefix(primary_target)
}

pub fn friendly_media_error(message: &str) -> String {
    let message = message.replace('\r', "");
    let lower = message.to_lowercase();
    if lower.contains("drm protected") {
        return "Esse video tem DRM/protecao e nao permite converter ou cortar sample.".into();
    }
    if lower.contains("private video") {
        return "Esse video esta privado e nao pode ser processado.".into();
    }
    if lower.contains("video unavailable") || lower.contains("not available") {
        return "Esse video nao esta disponivel para processamento.".into();
    }
    if lower.contains("sign in") || lower.contains("age-restricted") {
        return "O YouTube bloqueou esse video por login, idade ou restricao regional.".into();
    }
    if lower.contains("ffmpeg") && (lower.contains("not found") || lower.contains("no such file")) {
        return "FFmpeg nao foi encontrado para finalizar a conversao.".into();
    }
    message
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty() && !l.starts_with("Command failed:") && !l.starts_with("C:\\"))
        .map(str::to_string)
        .unwrap_or_else(|| "Falha ao processar essa midia.".into())
}

pub fn mask_user_paths(text: &str) -> String {
    let mut value = text.to_string();
    if let Some(home) = dirs::home_dir() {
        let home = home.to_string_lossy().to_string();
        if !home.is_empty() {
            value = value.replace(&home, "~");
        }
    }
    static WIN_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"([A-Za-z]:\\Users\\)[^\\\s]+").unwrap());
    static NIX_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(/(?:home|Users)/)[^/\s]+").unwrap());
    let value = WIN_RE.replace_all(&value, "${1}~");
    NIX_RE.replace_all(&value, "${1}~").to_string()
}

pub fn is_local_control_host(host: &str) -> bool {
    static RE: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r"^(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$").unwrap());
    RE.is_match(&host.trim().to_ascii_lowercase())
}

pub fn is_public_image_url(raw: &str) -> bool {
    let Ok(url) = Url::parse(raw) else { return false };
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return false;
    }
    let Some(host) = url.host_str() else { return false };
    let host = host.to_ascii_lowercase();
    if host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local") {
        return false;
    }
    if host.chars().all(|c| c.is_ascii_digit() || c == '.') || host.contains(':') || host.starts_with('[') {
        return false;
    }
    true
}

pub fn parse_invite_link(raw: &str) -> String {
    let Ok(url) = Url::parse(raw.trim()) else { return String::new() };
    if url.scheme() != "fluxo" {
        return String::new();
    }
    let kind = url.host_str().unwrap_or("").to_ascii_lowercase();
    let code = url.path().trim_matches('/').to_ascii_uppercase();
    let valid = (4..=8).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphanumeric());
    if (kind == "sala" || kind == "join") && valid {
        code
    } else {
        String::new()
    }
}

pub fn find_invite_in_args<I: IntoIterator<Item = String>>(args: I) -> String {
    args.into_iter().map(|a| parse_invite_link(&a)).find(|c| !c.is_empty()).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn targets() {
        assert_eq!(normalize_youtube_target("dQw4w9WgXcQ"), "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
        assert_eq!(normalize_youtube_target("lofi beats"), "ytsearch1:lofi beats");
        assert_eq!(youtube_video_id("https://youtu.be/dQw4w9WgXcQ?t=3"), "dQw4w9WgXcQ");
        assert_eq!(youtube_video_id("https://www.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
        assert!(is_youtube_collection_target("https://www.youtube.com/watch?v=x&list=PL123"));
        assert!(is_direct_soundcloud_target("https://on.soundcloud.com/abc"));
        let ghost = json!({"id": "ghost_spotify_1", "title": "Song", "query": "Song Artist", "url": "https://open.spotify.com/track/x"});
        assert_eq!(track_target_from_payload(&ghost), "ytsearch1:Song Artist");
    }

    #[test]
    fn names_and_text() {
        assert_eq!(sanitize_file_name("con", "x"), "_con");
        assert_eq!(sanitize_file_name(" a/b:c. ", "x"), "abc");
        assert_eq!(normalize_lookup_text("Ação  Música!"), "acao musica");
        assert_eq!(format_seconds_label(125.0), "2:05");
        assert_eq!(parse_invite_link("fluxo://sala/ab12"), "AB12");
        assert_eq!(parse_invite_link("fluxo://outro/ab12"), "");
        let payload = json!({"title": "Blue", "artist": "Eiffel 65"});
        assert_eq!(track_search_text(&payload, ""), "Eiffel 65 Blue");
    }
}
