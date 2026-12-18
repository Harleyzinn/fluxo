// Search, link import and stream resolution: the YouTube / SoundCloud / Spotify / Deezer
// part of the old main.js. Audio always comes from YouTube or SoundCloud; Spotify and
// Deezer only give track names, which the player then finds by search.

use crate::state::{AppState, CachedUrl, ProxyEntry, STREAM_CACHE_TTL_MS};
use crate::util::*;
use crate::ytdlp::strings;
use regex::Regex;
use serde_json::{json, Value};
use std::sync::{Arc, LazyLock};
use std::time::{Duration, Instant};
use url::Url;

type Res<T> = Result<T, String>;

async fn deadline<T>(ms: u64, label: &str, fut: impl std::future::Future<Output = Res<T>>) -> Res<T> {
    tokio::time::timeout(Duration::from_millis(ms), fut)
        .await
        .unwrap_or_else(|_| Err(format!("{label}: timeout")))
}

// ---------------------------------------------------------------- YouTube search

fn first_text(v: &Value) -> String {
    if let Some(t) = v.get("simpleText").and_then(Value::as_str) {
        return t.to_string();
    }
    v.get("runs")
        .and_then(Value::as_array)
        .map(|runs| runs.iter().filter_map(|r| r.get("text").and_then(Value::as_str)).collect::<String>())
        .unwrap_or_default()
}

fn collect_video_renderers<'a>(v: &'a Value, out: &mut Vec<&'a Value>, limit: usize) {
    if out.len() >= limit {
        return;
    }
    match v {
        Value::Object(map) => {
            if let Some(vr) = map.get("videoRenderer") {
                out.push(vr);
                return;
            }
            for child in map.values() {
                collect_video_renderers(child, out, limit);
            }
        }
        Value::Array(items) => {
            for child in items {
                collect_video_renderers(child, out, limit);
            }
        }
        _ => {}
    }
}

fn map_youtube_renderer(vr: &Value) -> Option<Value> {
    let id = vr.get("videoId")?.as_str()?.to_string();
    let title = first_text(vr.get("title").unwrap_or(&Value::Null));
    let mut author = first_text(vr.get("ownerText").unwrap_or(&Value::Null));
    if author.is_empty() {
        author = first_text(vr.get("longBylineText").unwrap_or(&Value::Null));
    }
    if author.is_empty() {
        author = "YouTube".into();
    }
    let duration = first_text(vr.get("lengthText").unwrap_or(&Value::Null));
    let url = format!("https://www.youtube.com/watch?v={id}");
    Some(json!({
        "id": id, "videoId": id,
        "title": if title.is_empty() { "Sem titulo".to_string() } else { title },
        "url": url, "duration": duration,
        "thumbnail": format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"),
        "artist": author, "author": author, "source": "YouTube"
    }))
}

fn extract_initial_data(html: &str) -> Option<Value> {
    for marker in ["var ytInitialData = ", "window[\"ytInitialData\"] = ", "ytInitialData = "] {
        if let Some(start) = html.find(marker) {
            let rest = &html[start + marker.len()..];
            let end = rest.find(";</script>").unwrap_or(rest.len());
            if let Ok(v) = serde_json::from_str::<Value>(&rest[..end]) {
                return Some(v);
            }
        }
    }
    None
}

/// Reads YouTube's own results page, like the yt-search package did: one HTTP request,
/// no yt-dlp process.
pub async fn search_youtube(state: &AppState, query: &str, limit: usize) -> Res<Vec<Value>> {
    let mut url = Url::parse("https://www.youtube.com/results").unwrap();
    url.query_pairs_mut().append_pair("search_query", query).append_pair("sp", "EgIQAQ==").append_pair("hl", "pt");
    let html = state
        .http
        .get(url)
        .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
        .header("Cookie", "SOCS=CAI; CONSENT=YES+cb")
        .timeout(Duration::from_secs(8))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;
    let data = extract_initial_data(&html).ok_or("YouTube mudou a pagina de busca")?;
    let mut renderers = Vec::new();
    collect_video_renderers(&data, &mut renderers, limit * 2);
    Ok(renderers.into_iter().filter_map(map_youtube_renderer).take(limit).collect())
}

fn best_thumbnail(info: &Value) -> String {
    if let Some(list) = info.get("thumbnails").and_then(Value::as_array) {
        if let Some(best) = list.iter().max_by_key(|t| t.get("width").and_then(Value::as_u64).unwrap_or(0)) {
            let u = s(best, "url");
            if !u.is_empty() {
                return u;
            }
        }
    }
    s(info, "thumbnail")
}

fn map_ytdlp_info(info: &Value, fallback_source: &str) -> Option<Value> {
    if !info.is_object() {
        return None;
    }
    let id = [s(info, "id"), s(info, "video_id")].into_iter().find(|v| !v.is_empty()).unwrap_or_default();
    let source = [s(info, "extractor_key"), s(info, "extractor")].into_iter().find(|v| !v.is_empty()).unwrap_or(fallback_source.to_string());
    let artist = ["uploader", "channel", "artist", "creator"].iter().map(|k| s(info, k)).find(|v| !v.is_empty()).unwrap_or(fallback_source.to_string());
    let mut webpage = [s(info, "webpage_url"), s(info, "original_url")].into_iter().find(|v| !v.is_empty()).unwrap_or_default();
    if webpage.is_empty() && is_direct_soundcloud_target(&s(info, "url")) {
        webpage = s(info, "url");
    }
    let url = if !webpage.is_empty() {
        webpage.clone()
    } else if !id.is_empty() {
        format!("https://www.youtube.com/watch?v={id}")
    } else {
        String::new()
    };
    let duration = {
        let d = s(info, "duration_string");
        if !d.is_empty() {
            d
        } else {
            info.get("duration").and_then(Value::as_f64).map(format_seconds_label).unwrap_or_default()
        }
    };
    let is_sc = source.to_lowercase().contains("soundcloud") || webpage.to_lowercase().contains("soundcloud");
    let title = s(info, "title");
    Some(json!({
        "id": if id.is_empty() { webpage.clone() } else { id },
        "title": if title.is_empty() { "Sem titulo".to_string() } else { title },
        "url": url, "duration": duration, "thumbnail": best_thumbnail(info),
        "artist": artist, "author": artist,
        "source": if is_sc { "SoundCloud" } else { "YouTube" }
    }))
}

fn entries_of(output: &Value) -> Vec<Value> {
    match output.get("entries").and_then(Value::as_array) {
        Some(list) if !list.is_empty() => list.iter().filter(|e| e.is_object()).cloned().collect(),
        _ if output.is_object() => vec![output.clone()],
        _ => Vec::new(),
    }
}

pub async fn search_with_ytdlp(state: &AppState, query: &str, limit: usize) -> Res<Vec<Value>> {
    let args = strings(&["--dump-single-json", "--no-warnings", "--flat-playlist", "--ignore-errors", "--socket-timeout", "10"]);
    let out = state
        .ytdlp
        .run(&format!("ytsearch{limit}:{query}"), &args, Duration::from_secs(15))
        .await
        .map_err(|e| e.0)?;
    let parsed: Value = serde_json::from_str(out.trim()).map_err(|e| e.to_string())?;
    Ok(entries_of(&parsed)
        .iter()
        .filter_map(|e| map_ytdlp_info(e, "YouTube"))
        .filter(|t| !s(t, "id").is_empty())
        .collect())
}

// ---------------------------------------------------------------- SoundCloud

fn map_soundcloud_track(track: &Value) -> Option<Value> {
    if s(track, "kind") != "track" {
        return None;
    }
    let numeric = s(track, "id");
    let permalink = s(track, "permalink_url");
    let artist = {
        let user = track.get("user").map(|u| s(u, "username")).unwrap_or_default();
        if !user.is_empty() {
            user
        } else {
            track.get("publisher_metadata").map(|m| s(m, "artist")).filter(|a| !a.is_empty()).unwrap_or("SoundCloud".into())
        }
    };
    let artwork = {
        let a = s(track, "artwork_url");
        let a = if a.is_empty() { track.get("user").map(|u| s(u, "avatar_url")).unwrap_or_default() } else { a };
        a.replace("-large.", "-t500x500.")
    };
    let title = s(track, "title");
    let ms = track.get("duration").and_then(Value::as_f64).unwrap_or(0.0);
    Some(json!({
        "id": if numeric.is_empty() { permalink.clone() } else { format!("soundcloud:{numeric}") },
        "soundcloudId": numeric,
        "title": if title.is_empty() { "Faixa do SoundCloud".to_string() } else { title },
        "url": permalink, "duration": format_seconds_label((ms / 1000.0).round()),
        "thumbnail": artwork, "artist": artist, "author": artist, "source": "SoundCloud"
    }))
}

async fn discover_soundcloud_client_id(state: &AppState) -> String {
    static SCRIPT_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r#"(?i)<script[^>]+src=["']([^"']+\.js)["']"#).unwrap());
    static ID_RES: LazyLock<[Regex; 3]> = LazyLock::new(|| {
        [
            Regex::new(r#"client_id\s*[:=]\s*["']([a-zA-Z0-9_-]{20,})["']"#).unwrap(),
            Regex::new(r"client_id=([a-zA-Z0-9_-]{20,})").unwrap(),
            Regex::new(r#"clientId\s*[:=]\s*["']([a-zA-Z0-9_-]{20,})["']"#).unwrap(),
        ]
    });
    let fetch = |u: String| async move {
        state.http.get(u).timeout(Duration::from_secs(8)).send().await.ok()?.text().await.ok()
    };
    if let Some(html) = fetch("https://soundcloud.com/".into()).await {
        let mut scripts: Vec<String> = SCRIPT_RE
            .captures_iter(&html)
            .map(|c| c[1].to_string())
            .filter(|src| src.contains("sndcdn.com/assets/"))
            .collect();
        scripts.reverse();
        for src in scripts.into_iter().take(12) {
            let full = if src.starts_with("//") { format!("https:{src}") } else { src };
            if let Some(js) = fetch(full).await {
                if let Some(id) = ID_RES.iter().find_map(|re| re.captures(&js).map(|c| c[1].to_string())) {
                    return id;
                }
            }
        }
    }
    "IRnK0myxxLJdwXXjybXQo71mXyDGpaM6".into()
}

async fn soundcloud_client_id(state: &AppState, force: bool) -> String {
    if !force {
        if let Some((id, until)) = state.soundcloud_client.lock().unwrap().clone() {
            if now_ms() < until {
                return id;
            }
        }
    }
    let id = discover_soundcloud_client_id(state).await;
    *state.soundcloud_client.lock().unwrap() = Some((id.clone(), now_ms() + 6 * 3600 * 1000));
    id
}

async fn soundcloud_api(state: &AppState, path: &str, params: &[(&str, String)]) -> Res<Value> {
    for retry in [false, true] {
        let client_id = soundcloud_client_id(state, retry).await;
        let mut url = Url::parse("https://api-v2.soundcloud.com").unwrap().join(path).map_err(|e| e.to_string())?;
        {
            let mut q = url.query_pairs_mut();
            for (k, v) in params {
                if !v.is_empty() {
                    q.append_pair(k, v);
                }
            }
            q.append_pair("client_id", &client_id);
        }
        let res = state
            .http
            .get(url)
            .header("Accept", "application/json")
            .timeout(Duration::from_secs(8))
            .send()
            .await
            .map_err(|e| e.to_string())?;
        let status = res.status().as_u16();
        if (status == 401 || status == 403) && !retry {
            continue;
        }
        if !res.status().is_success() {
            return Err(format!("SoundCloud API HTTP {status}"));
        }
        return res.json::<Value>().await.map_err(|e| e.to_string());
    }
    Err("SoundCloud API recusou o acesso".into())
}

async fn resolve_redirect(state: &AppState, raw: &str) -> String {
    match state.http.head(raw).timeout(Duration::from_secs(8)).send().await {
        Ok(res) => res.url().to_string(),
        Err(_) => match state.http.get(raw).timeout(Duration::from_secs(8)).send().await {
            Ok(res) => res.url().to_string(),
            Err(_) => raw.to_string(),
        },
    }
}

async fn resolve_soundcloud_url(state: &AppState, input: &str) -> String {
    let raw = extract_first_http_url(input);
    let short = Url::parse(&raw).ok().and_then(|u| u.host_str().map(is_soundcloud_short_host)).unwrap_or(false);
    if !short {
        return raw;
    }
    let resolved = resolve_redirect(state, &raw).await;
    if is_direct_soundcloud_target(&resolved) {
        resolved
    } else {
        raw
    }
}

pub async fn search_soundcloud(state: &AppState, query: &str, limit: usize) -> Res<Vec<Value>> {
    let data = soundcloud_api(state, "/search/tracks", &[("q", query.trim().to_string()), ("limit", limit.to_string())]).await?;
    Ok(data
        .get("collection")
        .and_then(Value::as_array)
        .map(|list| list.iter().filter_map(map_soundcloud_track).filter(|t| !s(t, "url").is_empty()).collect())
        .unwrap_or_default())
}

async fn soundcloud_stream_url(state: &AppState, input: &str) -> Res<Option<String>> {
    let target = resolve_soundcloud_url(state, input).await;
    let track = soundcloud_api(state, "/resolve", &[("url", target)]).await?;
    if s(&track, "kind") != "track" {
        return Ok(None);
    }
    let score = |t: &Value| {
        let protocol = t.get("format").map(|f| s(f, "protocol")).unwrap_or_default();
        let preset = s(t, "preset").to_lowercase();
        match protocol.as_str() {
            "progressive" => 0,
            "hls" if preset.starts_with("mp3") => 1,
            "hls" => 2,
            _ => 99,
        }
    };
    let mut candidates: Vec<Value> = track
        .pointer("/media/transcodings")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|t| !s(t, "url").is_empty() && score(t) < 99)
        .collect();
    candidates.sort_by_key(score);
    let client_id = soundcloud_client_id(state, false).await;
    for t in candidates {
        let Ok(res) = state
            .http
            .get(format!("{}?client_id={}", s(&t, "url"), client_id))
            .header("Accept", "application/json")
            .timeout(Duration::from_secs(8))
            .send()
            .await
        else {
            continue;
        };
        let Ok(data) = res.json::<Value>().await else { continue };
        let stream = s(&data, "url");
        if stream.is_empty() {
            continue;
        }
        if stream.contains(".m3u8") {
            // Encrypted HLS cannot play in the page.
            let manifest = match state.http.get(&stream).timeout(Duration::from_secs(8)).send().await {
                Ok(r) if r.status().is_success() => r.text().await.unwrap_or_default(),
                _ => continue,
            };
            if manifest.contains("METHOD=SAMPLE-AES") || manifest.contains("KEYFORMAT=") {
                continue;
            }
        }
        return Ok(Some(stream));
    }
    Ok(None)
}

async fn extract_soundcloud_tracks(state: &AppState, url: &str) -> Value {
    let target = resolve_soundcloud_url(state, url).await;
    if let Ok(resource) = soundcloud_api(state, "/resolve", &[("url", target.clone())]).await {
        let kind = s(&resource, "kind");
        let rows: Vec<Value> = if kind == "track" {
            vec![resource.clone()]
        } else {
            resource.get("tracks").and_then(Value::as_array).cloned().unwrap_or_default()
        };
        let tracks: Vec<Value> = rows.iter().filter_map(map_soundcloud_track).filter(|t| !s(t, "url").is_empty()).collect();
        if !tracks.is_empty() {
            let title = s(&resource, "title");
            let collection = tracks.len() > 1 || kind == "playlist" || kind == "system-playlist";
            return json!({
                "title": if title.is_empty() { if tracks.len() > 1 { "Playlist do SoundCloud" } else { "SoundCloud" }.to_string() } else { title },
                "tracks": tracks, "source": "SoundCloud", "isCollection": collection
            });
        }
    }
    let args = strings(&["--dump-single-json", "--no-warnings", "--ignore-errors"]);
    let Ok(out) = state.ytdlp.run(&target, &args, Duration::from_secs(60)).await else {
        return json!({ "title": "SoundCloud", "tracks": [], "source": "SoundCloud", "isCollection": false });
    };
    let parsed: Value = serde_json::from_str(out.trim()).unwrap_or(Value::Null);
    let tracks: Vec<Value> = entries_of(&parsed).iter().filter_map(|e| map_ytdlp_info(e, "SoundCloud")).filter(|t| !s(t, "url").is_empty()).collect();
    let title = s(&parsed, "title");
    let collection = tracks.len() > 1;
    json!({ "title": if title.is_empty() { "SoundCloud".into() } else { title }, "tracks": tracks, "source": "SoundCloud", "isCollection": collection })
}

// ---------------------------------------------------------------- YouTube links

async fn youtube_oembed(state: &AppState, video_id: &str) -> Option<Value> {
    let video_url = format!("https://www.youtube.com/watch?v={video_id}");
    let mut api = Url::parse("https://www.youtube.com/oembed").unwrap();
    api.query_pairs_mut().append_pair("url", &video_url).append_pair("format", "json");
    let res = state.http.get(api).timeout(Duration::from_secs(8)).send().await.ok()?;
    if !res.status().is_success() {
        return None;
    }
    let data: Value = res.json().await.ok()?;
    let author = { let a = s(&data, "author_name"); if a.is_empty() { "YouTube".to_string() } else { a } };
    let title = { let t = s(&data, "title"); if t.is_empty() { "Video do YouTube".to_string() } else { t } };
    let thumb = { let t = s(&data, "thumbnail_url"); if t.is_empty() { format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg") } else { t } };
    Some(json!({ "id": video_id, "videoId": video_id, "title": title, "url": video_url, "duration": "",
        "thumbnail": thumb, "artist": author, "author": author, "source": "YouTube" }))
}

async fn extract_youtube_tracks(state: &AppState, input: &str) -> Value {
    let target = normalize_youtube_target(input);
    let is_collection = is_youtube_collection_target(&target);
    let video_id = youtube_video_id(&target);
    let mut single: Option<Value> = None;
    if !video_id.is_empty() {
        single = youtube_oembed(state, &video_id).await;
        if !is_collection {
            if let Some(track) = &single {
                return json!({ "title": s(track, "title"), "tracks": [track], "source": "YouTube", "isCollection": false });
            }
        }
    }
    let mut args = strings(&["--dump-single-json", "--no-warnings", "--ignore-errors", "--socket-timeout", "10"]);
    args.push(if is_collection { "--flat-playlist".into() } else { "--no-playlist".into() });
    let fallback_title = if is_collection { "Playlist do YouTube" } else { "YouTube" };
    let out = match state.ytdlp.run(&target, &args, Duration::from_secs(90)).await {
        Ok(o) => o,
        Err(_) => {
            if let Some(track) = single {
                return json!({ "title": s(&track, "title"), "tracks": [track], "source": "YouTube", "isCollection": false });
            }
            return json!({ "title": fallback_title, "tracks": [], "source": "YouTube", "isCollection": is_collection });
        }
    };
    let parsed: Value = serde_json::from_str(out.trim()).unwrap_or(Value::Null);
    let tracks: Vec<Value> = entries_of(&parsed)
        .iter()
        .filter_map(|e| map_ytdlp_info(e, "YouTube"))
        .filter(|t| !s(t, "url").is_empty() || !s(t, "id").is_empty())
        .collect();
    let title = s(&parsed, "title");
    let collection = is_collection || tracks.len() > 1;
    json!({ "title": if title.is_empty() { fallback_title.to_string() } else { title }, "tracks": tracks, "source": "YouTube", "isCollection": collection })
}

// ---------------------------------------------------------------- search command

pub async fn search_audio(state: &AppState, query: &str) -> Res<Value> {
    let target = extract_first_http_url(query);
    if is_direct_soundcloud_target(&target) {
        return Ok(extract_soundcloud_tracks(state, &target).await);
    }
    if is_direct_youtube_target(&target) {
        return Ok(extract_youtube_tracks(state, &target).await);
    }
    let (yt, sc) = tokio::join!(
        deadline(8500, "YouTube", search_youtube(state, query, 8)),
        deadline(4500, "SoundCloud", search_soundcloud(state, query, 5)),
    );
    let mut providers = vec![
        json!({ "name": "YouTube", "ok": yt.is_ok(), "count": yt.as_ref().map(|v| v.len()).unwrap_or(0) }),
        json!({ "name": "SoundCloud", "ok": sc.is_ok(), "count": sc.as_ref().map(|v| v.len()).unwrap_or(0) }),
    ];
    let mut videos: Vec<Value> = yt.unwrap_or_default();
    videos.extend(sc.unwrap_or_default());
    if videos.is_empty() {
        if let Ok(found) = search_with_ytdlp(state, query, 10).await {
            if !found.is_empty() {
                providers[0] = json!({ "name": "YouTube", "ok": true, "count": found.len() });
                videos = found;
            }
        }
    }
    if videos.is_empty() && providers.iter().all(|p| p["ok"] == false) {
        return Err("Servicos de busca indisponiveis. Confira a conexao e tente novamente.".into());
    }
    Ok(json!({ "tracks": videos, "providers": providers }))
}

// ---------------------------------------------------------------- streams

fn format_for_quality(quality: &str) -> String {
    if quality == "audio" {
        return "bestaudio[ext=m4a]/bestaudio/best".into();
    }
    let h = max_height(quality).unwrap_or(720);
    format!(
        "best[height<={h}][vcodec!=none][acodec!=none][ext=mp4]/best[height<={h}][vcodec!=none][acodec!=none]/22/18/best[vcodec!=none][acodec!=none]/best"
    )
}

fn max_height(quality: &str) -> Option<u64> {
    match quality {
        "video" | "720p" => Some(720),
        "360p" => Some(360),
        "1080p" => Some(1080),
        "1440p" => Some(1440),
        "best" => Some(2160),
        _ => None,
    }
}

fn has_codec(v: &Value, key: &str) -> bool {
    let c = s(v, key);
    !c.is_empty() && c != "none"
}

fn pick_playable_url(output: &Value, wants_video: bool, max_h: Option<u64>) -> Option<String> {
    let playable_video = has_codec(output, "vcodec") && has_codec(output, "acodec");
    let direct = s(output, "url");
    if !direct.is_empty() && (!wants_video || playable_video) {
        return Some(direct);
    }
    let formats = output.get("formats").and_then(Value::as_array).cloned().unwrap_or_default();
    let height = |f: &Value| f.get("height").and_then(Value::as_u64).unwrap_or(0);
    if wants_video {
        if let Some(hls) = formats.iter().find(|f| {
            !s(f, "manifest_url").is_empty() && s(f, "protocol").starts_with("m3u8") && has_codec(f, "vcodec") && max_h.map(|m| height(f) <= m).unwrap_or(true)
        }) {
            return Some(s(hls, "manifest_url"));
        }
    }
    let mut playable: Vec<&Value> = formats
        .iter()
        .filter(|f| {
            if s(f, "url").is_empty() {
                return false;
            }
            if wants_video {
                let within = max_h.map(|m| height(f) == 0 || height(f) <= m).unwrap_or(true);
                within && has_codec(f, "vcodec") && has_codec(f, "acodec")
            } else {
                has_codec(f, "acodec")
            }
        })
        .collect();
    let score = |f: &Value| {
        let rate = f.get("abr").and_then(Value::as_f64).or_else(|| f.get("tbr").and_then(Value::as_f64)).unwrap_or(0.0);
        height(f) as f64 * 100000.0 + rate
    };
    playable.sort_by(|a, b| score(b).partial_cmp(&score(a)).unwrap_or(std::cmp::Ordering::Equal));
    playable.first().map(|f| s(f, "url"))
}

async fn stream_url_fast(state: &AppState, target: &str, format: &str) -> Res<Option<String>> {
    let args = strings(&["--get-url", "--no-warnings", "--no-playlist", "-f", format, "--socket-timeout", "8"]);
    match state.ytdlp.run_with_fallback(target, &args, Duration::from_secs(15)).await {
        Ok(out) => Ok(out.lines().map(str::trim).find(|l| l.starts_with("http://") || l.starts_with("https://")).map(String::from)),
        Err(e) => Err(friendly_media_error(&e.0)),
    }
}

async fn stream_url_with_metadata(state: &AppState, target: &str, format: &str, wants_video: bool, max_h: Option<u64>) -> Option<String> {
    let fmt = if wants_video { "bestaudio/best" } else { format };
    let args = vec![
        "--print".to_string(), "%(.{url,formats,requested_formats,vcodec,acodec})j".into(),
        "--skip-download".into(), "--no-warnings".into(), "--no-playlist".into(),
        "-f".into(), fmt.into(), "--socket-timeout".into(), "8".into(),
    ];
    for attempt in crate::ytdlp::EXTRACTOR_ATTEMPTS {
        let mut full = args.clone();
        full.extend(["--extractor-args".to_string(), attempt.to_string()]);
        if let Ok(out) = state.ytdlp.run(target, &full, Duration::from_secs(15)).await {
            if let Ok(parsed) = serde_json::from_str::<Value>(out.trim()) {
                if let Some(url) = pick_playable_url(&parsed, wants_video, max_h) {
                    return Some(url);
                }
            }
        }
    }
    None
}

fn read_cache(state: &AppState, key: &str) -> Option<String> {
    let mut cache = state.stream_cache.lock().unwrap();
    match cache.get(key) {
        Some(entry) if now_ms() < entry.expires_at => Some(entry.url.clone()),
        Some(_) => {
            cache.remove(key);
            None
        }
        None => None,
    }
}

fn write_cache(state: &AppState, key: &str, url: &str) {
    let mut expires_at = now_ms() + STREAM_CACHE_TTL_MS;
    if let Ok(parsed) = Url::parse(url) {
        if let Some((_, exp)) = parsed.query_pairs().find(|(k, _)| k == "expire") {
            if let Ok(secs) = exp.parse::<u64>() {
                if secs > 0 {
                    expires_at = expires_at.min((secs * 1000).saturating_sub(60_000));
                }
            }
        }
    }
    let mut cache = state.stream_cache.lock().unwrap();
    if cache.len() >= 200 {
        let oldest = cache.iter().min_by_key(|(_, v)| v.expires_at).map(|(k, _)| k.clone());
        if let Some(k) = oldest {
            cache.remove(&k);
        }
    }
    cache.insert(key.to_string(), CachedUrl { url: url.to_string(), expires_at });
}

pub fn forget_stream(state: &AppState, target: &str, quality: &str) {
    let key = format!("{}::{}", normalize_youtube_target(target), quality);
    state.stream_cache.lock().unwrap().remove(&key);
}

async fn direct_stream_url(state: &AppState, target: &str, quality: &str, force: bool) -> Res<Option<String>> {
    let normalized = normalize_youtube_target(target);
    if normalized.is_empty() {
        return Ok(None);
    }
    let key = format!("{normalized}::{quality}");
    if force {
        state.stream_cache.lock().unwrap().remove(&key);
    }
    if let Some(url) = read_cache(state, &key) {
        return Ok(Some(url));
    }
    // One lookup per track at a time: a second request waits and then reads the cache.
    let lock = state.stream_locks.lock().unwrap().entry(key.clone()).or_insert_with(|| Arc::new(tokio::sync::Mutex::new(()))).clone();
    let _guard = lock.lock().await;
    if let Some(url) = read_cache(state, &key) {
        return Ok(Some(url));
    }
    let wants_video = quality != "audio";
    let format = format_for_quality(quality);
    let max_h = max_height(quality);
    let mut result = None;
    if is_direct_soundcloud_target(&normalized) {
        if let Ok(Ok(Some(url))) = tokio::time::timeout(Duration::from_secs(12), soundcloud_stream_url(state, &normalized)).await {
            result = Some(url);
        }
    }
    if result.is_none() {
        result = if wants_video {
            stream_url_with_metadata(state, &normalized, &format, true, max_h).await
        } else {
            match stream_url_fast(state, &normalized, &format).await? {
                Some(url) => Some(url),
                None => stream_url_with_metadata(state, &normalized, &format, false, max_h).await,
            }
        };
    }
    if let Some(url) = &result {
        write_cache(state, &key, url);
    }
    state.stream_locks.lock().unwrap().remove(&key);
    Ok(result)
}

fn should_proxy(url: &str) -> bool {
    let Ok(parsed) = Url::parse(url.trim()) else { return false };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    if host == "127.0.0.1" || host == "localhost" {
        return false;
    }
    !parsed.path().to_ascii_lowercase().ends_with(".m3u8")
}

/// The page plays through Web Audio, which needs CORS headers that googlevideo does not
/// send, so streams go through the local server under a random token.
pub fn proxy_url(state: &AppState, upstream: &str, target: &str, quality: &str) -> String {
    let base = state.control_url();
    if !base.is_empty() && is_youtube_hls(upstream) {
        return hls_proxy_url(state, upstream);
    }
    if !should_proxy(upstream) || base.is_empty() {
        return upstream.to_string();
    }
    let token = random_hex(18);
    let mut entries = state.proxy_entries.lock().unwrap();
    entries.retain(|_, e| e.touched.elapsed() < Duration::from_millis(crate::state::STREAM_PROXY_TTL_MS));
    entries.insert(
        token.clone(),
        ProxyEntry { url: upstream.into(), target: truncate(target, 360), quality: truncate(quality, 32), touched: Instant::now() },
    );
    format!("{base}/stream/{token}")
}

// ---------------------------------------------------------------- HLS (YouTube video)

/// Hosts the HLS proxy will fetch from: YouTube's manifests and media servers only.
pub fn is_youtube_media_host(url: &str) -> bool {
    let Ok(parsed) = Url::parse(url) else { return false };
    if parsed.scheme() != "https" {
        return false;
    }
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    ["googlevideo.com", "youtube.com"].iter().any(|d| host == *d || host.ends_with(&format!(".{d}")))
}

fn is_youtube_hls(url: &str) -> bool {
    is_youtube_media_host(url) && Url::parse(url).map(|u| u.path().to_ascii_lowercase().ends_with(".m3u8")).unwrap_or(false)
}

/// YouTube's HLS manifests send no CORS headers, so the player (hls.js) cannot read them
/// straight from the page. Each manifest, playlist and segment goes through
/// /hls/<session>/<base64 url>, under a random session made per track.
pub fn hls_proxy_url(state: &AppState, upstream: &str) -> String {
    let session = random_hex(18);
    {
        let mut sessions = state.hls_sessions.lock().unwrap();
        sessions.retain(|_, t| t.elapsed() < Duration::from_millis(crate::state::STREAM_PROXY_TTL_MS));
        sessions.insert(session.clone(), Instant::now());
    }
    hls_item_url(&state.control_url(), &session, upstream)
}

pub fn hls_item_url(base: &str, session: &str, upstream: &str) -> String {
    use base64::Engine;
    let enc = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(upstream.as_bytes());
    // Playlists keep the .m3u8 ending: the player picks hls.js by it.
    let playlist = Url::parse(upstream).map(|u| u.path().to_ascii_lowercase().ends_with(".m3u8")).unwrap_or(false);
    format!("{base}/hls/{session}/{enc}{}", if playlist { ".m3u8" } else { "" })
}

pub fn hls_decode(enc: &str) -> Option<String> {
    use base64::Engine;
    let raw = enc.strip_suffix(".m3u8").unwrap_or(enc);
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(raw).ok()?;
    String::from_utf8(bytes).ok()
}

/// Points every URI in a playlist (lines and URI="..." attributes) back at the proxy.
pub fn rewrite_hls(body: &str, upstream: &str, base: &str, session: &str) -> String {
    let Ok(origin) = Url::parse(upstream) else { return body.to_string() };
    let wrap = |uri: &str| -> String {
        match origin.join(uri.trim()) {
            Ok(abs) if is_youtube_media_host(abs.as_str()) => hls_item_url(base, session, abs.as_str()),
            _ => uri.to_string(),
        }
    };
    let attr = regex::Regex::new(r#"URI="([^"]+)""#).unwrap();
    body.lines()
        .map(|line| {
            let t = line.trim();
            if t.is_empty() {
                line.to_string()
            } else if t.starts_with('#') {
                attr.replace_all(line, |c: &regex::Captures| format!("URI=\"{}\"", wrap(&c[1]))).into_owned()
            } else {
                wrap(t)
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

async fn build_candidates(state: &AppState, text: &str, limit: usize) -> Vec<(String, &'static str)> {
    let clean = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out: Vec<(String, &'static str)> = Vec::new();
    if clean.is_empty() {
        return out;
    }
    fn push(out: &mut Vec<(String, &'static str)>, target: String, source: &'static str) {
        let normalized = normalize_youtube_target(&target);
        if !normalized.is_empty() && !out.iter().any(|(t, _)| t.eq_ignore_ascii_case(&normalized)) {
            out.push((normalized, source));
        }
    }
    if let Ok(tracks) = search_youtube(state, &clean, limit).await {
        for t in tracks {
            push(&mut out, s(&t, "url"), "yt-search");
        }
    }
    if out.is_empty() {
        if let Ok(tracks) = search_with_ytdlp(state, &clean, limit).await {
            for t in tracks {
                let u = s(&t, "url");
                push(&mut out, if u.is_empty() { s(&t, "id") } else { u }, "yt-dlp-search");
            }
        }
    }
    out.truncate(limit);
    out
}

pub async fn resolve_track_stream(state: &AppState, payload: &Value, quality: &str, force: bool) -> Res<Value> {
    if crate::library::is_local_track(payload) {
        return crate::library::resolve_local_stream(state, payload, quality);
    }
    let primary = track_target_from_payload(payload);
    if primary.is_empty() {
        return Ok(Value::Null);
    }
    let is_search = primary.to_ascii_lowercase().starts_with("ytsearch");
    let direct = match direct_stream_url(state, &primary, quality, force).await {
        Ok(url) => url,
        Err(e) if !is_search => return Err(e),
        Err(_) => None,
    };
    if let Some(url) = direct {
        return Ok(json!({ "url": proxy_url(state, &url, &primary, quality), "upstreamUrl": url, "target": primary, "source": "direct", "quality": quality }));
    }
    // A failed concrete URL must never silently play a different recording.
    if !is_search {
        return Ok(Value::Null);
    }
    let text = track_search_text(payload, &primary);
    if text.is_empty() {
        return Ok(Value::Null);
    }
    for (candidate, source) in build_candidates(state, &text, 2).await {
        if candidate.eq_ignore_ascii_case(&primary) {
            continue;
        }
        if let Ok(Some(url)) = direct_stream_url(state, &candidate, quality, false).await {
            return Ok(json!({ "url": proxy_url(state, &url, &candidate, quality), "upstreamUrl": url, "target": candidate, "source": source, "quality": quality }));
        }
    }
    Ok(Value::Null)
}

// ---------------------------------------------------------------- Spotify and Deezer

fn no_redirect_client() -> reqwest::Client {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(15))
        .build()
        .expect("cliente http")
}

async fn follow_short_link(start: Url, allowed: &[&str], final_check: impl Fn(&Url) -> bool, err: &str) -> Res<Url> {
    let client = no_redirect_client();
    let mut url = start;
    for _ in 0..6 {
        let host = url.host_str().unwrap_or("").to_ascii_lowercase();
        if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() || url.port().is_some() || !allowed.contains(&host.as_str()) {
            return Err(err.into());
        }
        if final_check(&url) {
            return Ok(url);
        }
        let res = client.head(url.clone()).send().await.map_err(|e| e.to_string())?;
        let location = res.headers().get("location").and_then(|v| v.to_str().ok()).map(String::from);
        match (res.status().is_redirection(), location) {
            (true, Some(loc)) => url = url.join(&loc).map_err(|e| e.to_string())?,
            _ => return Err("Link curto indisponivel.".into()),
        }
    }
    Err("O link tem redirecionamentos demais.".into())
}

fn mmss(seconds: f64) -> String {
    let total = seconds.max(0.0).round() as u64;
    format!("{}:{:02}", total / 60, total % 60)
}

fn parse_spotify_embed(html: &str, kind: &str) -> Res<Value> {
    static NEXT_RE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?is)<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>(.*?)</script>"#).unwrap()
    });
    let unavailable = "O Spotify nao disponibilizou essa colecao. Confira se ela e publica.";
    let raw = NEXT_RE.captures(html).map(|c| c[1].to_string()).ok_or(unavailable)?;
    let data: Value = serde_json::from_str(&raw).map_err(|_| unavailable)?;
    let entity = data.pointer("/props/pageProps/state/data/entity").cloned().ok_or(unavailable)?;
    let images = entity
        .pointer("/visualIdentity/image")
        .or_else(|| entity.pointer("/coverArt/sources"))
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let width = |i: &Value| i.get("maxWidth").or_else(|| i.get("width")).and_then(Value::as_u64).unwrap_or(0);
    let cover = images.iter().max_by_key(|i| width(i)).map(|i| s(i, "url")).unwrap_or_default();
    let rows: Vec<Value> = if kind == "track" { vec![entity.clone()] } else { entity.get("trackList").and_then(Value::as_array).cloned().unwrap_or_default() };
    static TRACK_URI: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^spotify:track:([a-zA-Z0-9]{22})$").unwrap());
    let entity_id = s(&entity, "id");
    let tracks: Vec<Value> = rows
        .iter()
        .enumerate()
        .filter(|(_, t)| !s(t, "title").trim().is_empty() && { let k = s(t, "entityType"); k.is_empty() || k == "track" })
        .map(|(index, t)| {
            let title = s(t, "title").trim().to_string();
            let mut artist = t
                .get("artists")
                .and_then(Value::as_array)
                .map(|a| a.iter().map(|x| s(x, "name")).filter(|n| !n.is_empty()).collect::<Vec<_>>().join(", "))
                .unwrap_or_default();
            if artist.is_empty() {
                artist = s(t, "subtitle");
            }
            if artist.is_empty() && kind == "album" {
                artist = s(&entity, "subtitle");
            }
            let seconds = t.get("duration").and_then(Value::as_f64).unwrap_or(0.0) / 1000.0;
            let spotify_id = TRACK_URI.captures(&s(t, "uri")).map(|c| c[1].to_string());
            json!({
                "id": format!("ghost_spotify_{}", spotify_id.clone().unwrap_or(format!("{entity_id}_{index}"))),
                "title": title, "artist": artist, "thumbnail": cover, "duration": mmss(seconds),
                "isGhost": true, "query": format!("{title} {artist}").trim(), "source": "Spotify",
                "spotifyUrl": spotify_id.map(|id| format!("https://open.spotify.com/track/{id}")).unwrap_or_default()
            })
        })
        .collect();
    if tracks.is_empty() {
        return Err("Nenhuma musica publica foi encontrada neste link do Spotify.".into());
    }
    let queries: Vec<Value> = tracks.iter().map(|t| t["query"].clone()).collect();
    let name = [s(&entity, "name"), s(&entity, "title")].into_iter().find(|v| !v.is_empty()).unwrap_or("Spotify".into());
    Ok(json!({
        "title": name, "tracks": tracks, "searchQueries": queries, "source": "Spotify",
        "warning": if kind == "track" { "" } else { "Faixas disponibilizadas pelo Spotify. A lista publica pode ser parcial; colecoes privadas nao sao acessiveis." }
    }))
}

pub async fn spotify_info(state: &AppState, input: &str) -> Res<Value> {
    static URI_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^spotify:(track|album|playlist):([a-zA-Z0-9]{22})$").unwrap());
    static PATH_RE: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r"(?i)^/(?:intl-[a-z-]+/)?(?:embed/)?(playlist|album|track)/([a-zA-Z0-9]{22})/?$").unwrap()
    });
    let raw = input.trim();
    let url = if let Some(c) = URI_RE.captures(raw) {
        Url::parse(&format!("https://open.spotify.com/{}/{}", c[1].to_lowercase(), &c[2])).unwrap()
    } else {
        let start = Url::parse(raw).map_err(|_| "Use um link publico do Spotify.")?;
        follow_short_link(start, &["open.spotify.com", "spotify.link"], |u| u.host_str() == Some("open.spotify.com"), "Use um link publico do Spotify.").await?
    };
    let caps = PATH_RE.captures(url.path()).ok_or("Cole um link de musica, album ou playlist publica do Spotify.")?;
    let (kind, id) = (caps[1].to_lowercase(), caps[2].to_string());
    let res = state
        .http
        .get(format!("https://open.spotify.com/embed/{kind}/{id}"))
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|_| "Nao foi possivel acessar o Spotify.")?;
    if !res.status().is_success() {
        return Err(format!("Spotify indisponivel (HTTP {}). Tente novamente mais tarde.", res.status().as_u16()));
    }
    let html = res.text().await.map_err(|e| e.to_string())?;
    parse_spotify_embed(&html, &kind)
}

const DEEZER_HOSTS: [&str; 4] = ["www.deezer.com", "deezer.com", "link.deezer.com", "deezer.page.link"];

fn parse_deezer_path(url: &Url) -> Option<(String, String)> {
    static RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)^/(?:[a-z]{2}(?:-[a-z]{2})?/)?(playlist|album|track)/(\d{1,20})/?$").unwrap());
    RE.captures(url.path()).map(|c| (c[1].to_lowercase(), c[2].to_string()))
}

async fn deezer_json(state: &AppState, api: &str) -> Res<Value> {
    let res = state.http.get(api).timeout(Duration::from_secs(20)).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("Deezer indisponivel (HTTP {}).", res.status().as_u16()));
    }
    let data: Value = res.json().await.map_err(|e| e.to_string())?;
    if let Some(err) = data.get("error") {
        let msg = s(err, "message");
        return Err(if msg == "no data" { "Essa colecao do Deezer nao existe ou e privada.".into() } else { format!("Deezer: {}", if msg.is_empty() { "erro".into() } else { msg }) });
    }
    Ok(data)
}

pub async fn deezer_info(state: &AppState, input: &str) -> Res<Value> {
    let start = Url::parse(input.trim()).map_err(|_| "Use um link publico do Deezer.")?;
    let short = ["link.deezer.com", "deezer.page.link"];
    let url = follow_short_link(
        start,
        &DEEZER_HOSTS,
        |u| parse_deezer_path(u).is_some() || !short.contains(&u.host_str().unwrap_or("")),
        "Use um link publico do Deezer.",
    )
    .await?;
    let (kind, id) = parse_deezer_path(&url).ok_or("Cole um link de musica, album ou playlist publica do Deezer.")?;
    let entity = deezer_json(state, &format!("https://api.deezer.com/{kind}/{id}")).await?;
    let cover = [s(&entity, "picture_medium"), s(&entity, "cover_medium"), entity.get("album").map(|a| s(a, "cover_medium")).unwrap_or_default()]
        .into_iter()
        .find(|v| !v.is_empty())
        .unwrap_or_default();
    let mut rows: Vec<Value> = if kind == "track" { vec![entity.clone()] } else { entity.pointer("/tracks/data").and_then(Value::as_array).cloned().unwrap_or_default() };
    let mut next = if kind == "track" { String::new() } else { entity.pointer("/tracks/next").and_then(Value::as_str).unwrap_or("").to_string() };
    while !next.is_empty() && rows.len() < 1000 && next.starts_with("https://api.deezer.com/") {
        let page = deezer_json(state, &next).await?;
        rows.extend(page.get("data").and_then(Value::as_array).cloned().unwrap_or_default());
        next = s(&page, "next");
    }
    let tracks: Vec<Value> = rows
        .iter()
        .take(1000)
        .filter(|t| !s(t, "title").trim().is_empty())
        .map(|t| {
            let title = s(t, "title").trim().to_string();
            let artist = t.get("artist").map(|a| s(a, "name")).unwrap_or_default().trim().to_string();
            let digits: String = s(t, "id").chars().filter(|c| c.is_ascii_digit()).collect();
            let thumb = t.get("album").map(|a| { let m = s(a, "cover_medium"); if m.is_empty() { s(a, "cover") } else { m } }).filter(|v| !v.is_empty()).unwrap_or(cover.clone());
            let link = s(t, "link");
            json!({
                "id": format!("ghost_deezer_{}", if digits.is_empty() { random_hex(6) } else { digits }),
                "title": title, "artist": artist, "thumbnail": thumb,
                "duration": mmss(t.get("duration").and_then(Value::as_f64).unwrap_or(0.0)),
                "isGhost": true, "query": format!("{title} {artist}").trim(), "source": "Deezer",
                "deezerUrl": if link.starts_with("https://www.deezer.com/") { link } else { String::new() }
            })
        })
        .collect();
    if tracks.is_empty() {
        return Err("Nenhuma musica publica foi encontrada neste link do Deezer.".into());
    }
    let queries: Vec<Value> = tracks.iter().map(|t| t["query"].clone()).collect();
    let title = s(&entity, "title");
    Ok(json!({
        "title": if title.is_empty() { "Deezer".into() } else { title }, "tracks": tracks, "searchQueries": queries, "source": "Deezer",
        "warning": if kind == "track" { "" } else { "Faixas importadas do Deezer; o audio de cada uma e encontrado pela busca." }
    }))
}

// ---------------------------------------------------------------- downloads

pub async fn save_audio(state: &AppState, target: &str, folder: std::path::PathBuf, title: &str, format: &str, section: Option<(f64, f64)>) -> Value {
    if let Err(e) = tokio::fs::create_dir_all(&folder).await {
        return json!({ "success": false, "error": e.to_string() });
    }
    let output = folder.join(format!("{}.%(ext)s", escape_ytdlp_template(title)));
    let mut args = vec![
        "-x".to_string(), "--audio-format".into(), format.into(), "--audio-quality".into(), "0".into(),
        "-f".into(), "bestaudio/best".into(), "-o".into(), output.to_string_lossy().to_string(),
        "--no-warnings".into(), "--no-playlist".into(),
    ];
    if let Some((start, end)) = section {
        args.extend(["--download-sections".into(), format!("*{start}-{end}"), "--force-keyframes-at-cuts".into()]);
    }
    match state.ytdlp.run_with_fallback(target, &args, Duration::from_secs(30 * 60)).await {
        Ok(_) => json!({ "success": true, "path": folder.to_string_lossy() }),
        Err(e) => json!({ "success": false, "error": friendly_media_error(&e.0) }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_audio_format() {
        let out = json!({ "formats": [
            { "url": "a", "acodec": "opus", "vcodec": "none", "abr": 50.0 },
            { "url": "b", "acodec": "opus", "vcodec": "none", "abr": 160.0 },
            { "url": "c", "acodec": "none", "vcodec": "vp9", "height": 1080 }
        ]});
        assert_eq!(pick_playable_url(&out, false, None).as_deref(), Some("b"));
        assert!(format_for_quality("1080p").contains("height<=1080"));
    }

    #[test]
    fn parses_youtube_page() {
        let html = r#"<script>var ytInitialData = {"contents":{"x":[{"videoRenderer":{"videoId":"dQw4w9WgXcQ","title":{"runs":[{"text":"Song"}]},"ownerText":{"runs":[{"text":"Artist"}]},"lengthText":{"simpleText":"3:33"}}}]}};</script>"#;
        let data = extract_initial_data(html).unwrap();
        let mut found = Vec::new();
        collect_video_renderers(&data, &mut found, 10);
        let track = map_youtube_renderer(found[0]).unwrap();
        assert_eq!(track["artist"], "Artist");
        assert_eq!(track["duration"], "3:33");
    }

    #[test]
    fn parses_spotify_embed() {
        let html = r#"<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"state":{"data":{"entity":{"id":"x","name":"Mix","trackList":[{"title":"One","subtitle":"Band","uri":"spotify:track:0123456789abcdefghijkl","duration":61000}]}}}}}}</script>"#;
        let info = parse_spotify_embed(html, "playlist").unwrap();
        assert_eq!(info["tracks"][0]["query"], "One Band");
        assert_eq!(info["tracks"][0]["duration"], "1:01");
    }
}

/// Real network checks: `cargo test -- --ignored online`.
#[cfg(test)]
mod online {
    use super::*;

    fn state() -> AppState {
        AppState::new(None, std::env::temp_dir().join("fluxo-online-test"))
    }

    #[tokio::test]
    #[ignore]
    async fn online_search_and_stream() {
        let st = state();
        let found = search_audio(&st, "Daft Punk One More Time").await.unwrap();
        println!("providers: {}", found["providers"]);
        let tracks = found["tracks"].as_array().unwrap();
        assert!(!tracks.is_empty());
        println!("first: {} - {}", tracks[0]["artist"], tracks[0]["title"]);
        let yt = tracks.iter().find(|t| t["source"] == "YouTube").unwrap();
        let stream = resolve_track_stream(&st, yt, "audio", false).await.unwrap();
        println!("stream source={} upstream={}", stream["source"], s(&stream, "upstreamUrl").chars().take(60).collect::<String>());
        assert!(s(&stream, "upstreamUrl").starts_with("https://"));
        let ghost = json!({ "id": "ghost_spotify_x", "title": "Blue", "artist": "Eiffel 65", "query": "Blue Eiffel 65" });
        let g = resolve_track_stream(&st, &ghost, "audio", false).await.unwrap();
        assert!(s(&g, "upstreamUrl").starts_with("https://"));
    }

    #[tokio::test]
    #[ignore]
    async fn online_imports() {
        let st = state();
        let sp = spotify_info(&st, "https://open.spotify.com/album/2noRn2Aes5aoNVsU6iWThc").await;
        println!("spotify: {:?}", sp.as_ref().map(|v| (v["title"].clone(), v["tracks"].as_array().map(|a| a.len()))));
        let dz = deezer_info(&st, "https://www.deezer.com/album/302127").await.unwrap();
        println!("deezer: {} tracks={}", dz["title"], dz["tracks"].as_array().unwrap().len());
        let yt = search_audio(&st, "https://www.youtube.com/watch?v=dQw4w9WgXcQ").await.unwrap();
        println!("yt link: {}", yt["tracks"][0]["title"]);
        let sc = search_soundcloud(&st, "Tycho Awake", 2).await.unwrap();
        println!("soundcloud: {}", sc.len());
        if let Some(track) = sc.first() {
            let stream = resolve_track_stream(&st, track, "audio", false).await.unwrap();
            println!("sc stream: {}", s(&stream, "upstreamUrl").chars().take(50).collect::<String>());
        }
        assert!(sp.is_ok());
    }
}


#[cfg(test)]
mod hls_tests {
    use super::*;

    #[test]
    fn rewrites_playlists_through_proxy() {
        let master = "#EXTM3U\n#EXT-X-MEDIA:URI=\"https://manifest.googlevideo.com/a/playlist/index.m3u8\",TYPE=AUDIO\n#EXT-X-STREAM-INF:BANDWIDTH=1\nhttps://manifest.googlevideo.com/v/playlist/index.m3u8\nhttps://evil.example/x.ts\n";
        let out = rewrite_hls(master, "https://manifest.googlevideo.com/api/manifest/hls_variant/x/index.m3u8", "http://127.0.0.1:38995", "s1");
        let lines: Vec<&str> = out.lines().collect();
        assert!(lines[1].starts_with("#EXT-X-MEDIA:URI=\"http://127.0.0.1:38995/hls/s1/") && lines[1].contains(".m3u8\",TYPE=AUDIO"));
        assert!(lines[3].starts_with("http://127.0.0.1:38995/hls/s1/") && lines[3].ends_with(".m3u8"));
        assert_eq!(lines[4], "https://evil.example/x.ts");
        let enc = lines[3].rsplit('/').next().unwrap();
        assert_eq!(hls_decode(enc).unwrap(), "https://manifest.googlevideo.com/v/playlist/index.m3u8");
        let seg = hls_item_url("http://b", "s", "https://rr1.googlevideo.com/videoplayback/x/index.m3u8/govp/1/file/seg.ts");
        assert!(!seg.ends_with(".m3u8"));
        assert!(!is_youtube_media_host("http://rr1.googlevideo.com/x"));
        assert!(!is_youtube_media_host("https://googlevideo.com.evil.io/x"));
    }
}
