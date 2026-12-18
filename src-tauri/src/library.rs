// Offline library (Downloads/Fluxo Music), plugins folder, local error log and
// cover palette.

use crate::state::AppState;
use crate::util::*;
use serde_json::{json, Value};
use std::io::Write;
use std::path::{Component, Path, PathBuf};
use std::time::Duration;

const AUDIO_EXTENSIONS: [&str; 8] = ["mp3", "m4a", "aac", "ogg", "opus", "wav", "flac", "webm"];
const MAX_FILES: usize = 4000;
const MAX_DEPTH: usize = 4;

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_local_track(track: &Value) -> bool {
    track.is_object() && s(track, "id").to_ascii_lowercase().starts_with("local:")
}

fn resolve_library_file(state: &AppState, local_id: &str) -> Option<PathBuf> {
    let relative = local_id.get(6..).unwrap_or("").replace('\\', "/");
    if relative.is_empty() || relative.contains('\0') {
        return None;
    }
    let rel = Path::new(&relative);
    // Only plain names: no "..", no drive or root that would leave the library folder.
    if rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return None;
    }
    let absolute = state.library_root().join(rel);
    is_audio(&absolute).then_some(absolute)
}

fn parse_file_name(path: &Path) -> (String, String) {
    let base = path.file_stem().and_then(|s| s.to_str()).unwrap_or("").replace('_', " ").trim().to_string();
    let parts: Vec<&str> = base.splitn(2, " - ").collect();
    let parts = if parts.len() == 2 { parts } else { base.splitn(2, " – ").collect() };
    if parts.len() == 2 {
        let artist = parts[0].trim();
        let title = parts[1].trim();
        return (
            if artist.is_empty() { "Arquivo local".into() } else { artist.into() },
            if title.is_empty() { base.clone() } else { title.into() },
        );
    }
    ("Arquivo local".into(), if base.is_empty() { "Faixa local".into() } else { base })
}

pub fn scan_library(state: &AppState) -> Value {
    let root = state.library_root();
    let mut tracks: Vec<Value> = Vec::new();
    fn walk(root: &Path, dir: &Path, depth: usize, tracks: &mut Vec<Value>) {
        if depth > MAX_DEPTH || tracks.len() >= MAX_FILES {
            return;
        }
        let Ok(entries) = std::fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            if tracks.len() >= MAX_FILES {
                return;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            let Ok(meta) = entry.metadata() else { continue };
            if meta.is_dir() {
                walk(root, &path, depth + 1, tracks);
            } else if meta.is_file() && is_audio(&path) {
                let relative = path.strip_prefix(root).unwrap_or(&path).components().map(|c| c.as_os_str().to_string_lossy().to_string()).collect::<Vec<_>>().join("/");
                let folder = relative.rsplit_once('/').map(|(f, _)| f.to_string()).unwrap_or_default();
                let (artist, title) = parse_file_name(&path);
                let modified = meta.modified().ok().and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
                tracks.push(json!({
                    "id": format!("local:{relative}"), "artist": artist, "title": title, "album": folder,
                    "source": "local", "size": meta.len(), "modifiedAt": modified
                }));
            }
        }
    }
    walk(&root, &root, 0, &mut tracks);
    tracks.sort_by_key(|t| std::cmp::Reverse(t["modifiedAt"].as_u64().unwrap_or(0)));
    let truncated = tracks.len() >= MAX_FILES;
    json!({ "root": root.to_string_lossy(), "tracks": tracks, "truncated": truncated })
}

pub fn resolve_local_stream(state: &AppState, track: &Value, quality: &str) -> Result<Value, String> {
    let absolute = resolve_library_file(state, &s(track, "id")).ok_or("Arquivo local invalido.")?;
    if !absolute.is_file() {
        return Err("Arquivo local nao encontrado. Ele foi movido ou apagado?".into());
    }
    let base = state.control_url();
    if base.is_empty() {
        return Err("Servidor local ainda iniciando. Tente de novo.".into());
    }
    let mut tokens = state.local_tokens.lock().unwrap();
    let token = tokens.iter().find(|(_, p)| **p == absolute).map(|(t, _)| t.clone()).unwrap_or_else(|| {
        let t = random_hex(18);
        tokens.insert(t.clone(), absolute.clone());
        t
    });
    Ok(json!({ "url": format!("{base}/local/{token}"), "target": s(track, "id"), "source": "local", "quality": quality }))
}

// ---------------------------------------------------------------- plugins

fn ensure_plugin_starter(state: &AppState) {
    let dir = state.plugins_dir();
    let _ = std::fs::create_dir_all(&dir);
    let starter = dir.join("fluxo-starter.json");
    if starter.exists() {
        return;
    }
    let plugin = json!({
        "id": "fluxo-starter",
        "name": "Fluxo Starter Commands",
        "description": "Exemplos seguros da Plugin API: comandos declarativos que o Fluxo executa sem rodar codigo externo.",
        "version": "1.0.0",
        "commands": [
            { "id": "search-lofi", "label": "Buscar lo-fi", "action": { "type": "search", "query": "lofi hip hop radio study" } },
            { "id": "theme-matrix", "label": "Tema Matrix", "action": { "type": "theme", "value": "matrix" } },
            { "id": "eq-podcast", "label": "EQ Podcast", "action": { "type": "eq", "value": "vocal" } }
        ]
    });
    let _ = std::fs::write(&starter, serde_json::to_string_pretty(&plugin).unwrap_or_default());
}

pub fn scan_plugins(state: &AppState) -> Value {
    ensure_plugin_starter(state);
    let dir = state.plugins_dir();
    let mut plugins = Vec::new();
    let mut files: Vec<PathBuf> = std::fs::read_dir(&dir)
        .map(|r| r.flatten().map(|e| e.path()).filter(|p| p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("json")).unwrap_or(false)).collect())
        .unwrap_or_default();
    files.sort();
    for path in files {
        let file = path.file_name().unwrap_or_default().to_string_lossy().to_string();
        let stem = path.file_stem().unwrap_or_default().to_string_lossy().to_string();
        match std::fs::read_to_string(&path).map_err(|e| e.to_string()).and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string())) {
            Ok(parsed) => {
                let commands: Vec<Value> = parsed
                    .get("commands")
                    .and_then(Value::as_array)
                    .map(|list| {
                        list.iter()
                            .filter(|c| c.get("action").is_some())
                            .take(24)
                            .map(|c| {
                                let id = [s(c, "id"), s(c, "label")].into_iter().find(|v| !v.is_empty()).unwrap_or("command".into());
                                let label = [s(c, "label"), s(c, "id")].into_iter().find(|v| !v.is_empty()).unwrap_or("Comando".into());
                                json!({ "id": truncate(&id, 80), "label": truncate(&label, 120), "action": c["action"] })
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                let id = { let v = s(&parsed, "id"); if v.is_empty() { stem.clone() } else { v } };
                let name = [s(&parsed, "name"), s(&parsed, "id"), file.clone()].into_iter().find(|v| !v.is_empty()).unwrap_or_default();
                let version = { let v = s(&parsed, "version"); if v.is_empty() { "0.0.0".into() } else { v } };
                plugins.push(json!({
                    "id": truncate(&id, 80), "name": truncate(&name, 120),
                    "description": truncate(&s(&parsed, "description"), 240), "version": truncate(&version, 32),
                    "file": file, "path": path.to_string_lossy(), "commands": commands
                }));
            }
            Err(error) => plugins.push(json!({
                "id": stem, "name": file, "description": format!("Plugin invalido: {error}"), "version": "erro",
                "file": file, "path": path.to_string_lossy(), "commands": [], "error": error
            })),
        }
    }
    json!({ "directory": dir.to_string_lossy(), "plugins": plugins })
}

// ---------------------------------------------------------------- error log

pub fn record_error(state: &AppState, source: &str, message: &str, stack: &str) {
    let entry = json!({
        "at": iso_now(),
        "source": truncate(source, 40),
        "message": truncate(&mask_user_paths(message), 600),
        "stack": truncate(&mask_user_paths(stack).lines().take(8).collect::<Vec<_>>().join("\n"), 1600),
    });
    {
        let mut log = state.errors.lock().unwrap();
        match log.last_mut() {
            Some(last) if last["message"] == entry["message"] && last["source"] == entry["source"] => {
                last["count"] = json!(last["count"].as_u64().unwrap_or(1) + 1);
                last["at"] = entry["at"].clone();
            }
            _ => {
                log.push(entry.clone());
                let len = log.len();
                if len > 200 {
                    log.drain(0..len - 200);
                }
            }
        }
    }
    let dir = state.logs_dir();
    let _ = std::fs::create_dir_all(&dir);
    let file = dir.join("fluxo-erros.log");
    if std::fs::metadata(&file).map(|m| m.len() > 512 * 1024).unwrap_or(false) {
        let _ = std::fs::rename(&file, dir.join("fluxo-erros.log.1"));
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&file) {
        let stack = entry["stack"].as_str().unwrap_or("");
        let _ = writeln!(
            f,
            "{} [{}] {}{}",
            entry["at"].as_str().unwrap_or(""),
            entry["source"].as_str().unwrap_or(""),
            entry["message"].as_str().unwrap_or(""),
            if stack.is_empty() { String::new() } else { format!("\n{stack}") }
        );
    }
}

pub fn error_report(state: &AppState, version: &str) -> String {
    let mut lines = vec![
        format!("Fluxo Music {version}"),
        format!("Sistema: {} ({})", std::env::consts::OS, std::env::consts::ARCH),
        "Nucleo: Rust (Tauri) / WebView do sistema".to_string(),
        format!("Gerado em: {}", iso_now()),
        String::new(),
    ];
    let log = state.errors.lock().unwrap();
    if log.is_empty() {
        lines.push("Nenhum erro registrado desde que o app abriu.".into());
    }
    let skip = log.len().saturating_sub(40);
    for entry in log.iter().skip(skip) {
        let count = entry["count"].as_u64().map(|c| format!(" (x{c})")).unwrap_or_default();
        lines.push(format!("{} [{}]{} {}", s(entry, "at"), s(entry, "source"), count, s(entry, "message")));
        let stack = s(entry, "stack");
        if !stack.is_empty() {
            lines.push(stack.lines().map(|l| format!("    {}", l.trim())).collect::<Vec<_>>().join("\n"));
        }
    }
    lines.join("\n")
}

// ---------------------------------------------------------------- cover palette

fn rgb_to_hsl(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let (r, g, b) = (r / 255.0, g / 255.0, b / 255.0);
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if max == min {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
    let h = if max == r {
        (g - b) / d + if g < b { 6.0 } else { 0.0 }
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    (h * 60.0, s, l)
}

fn hsl_to_rgb(h: f64, s: f64, l: f64) -> [f64; 3] {
    let k = |n: f64| (n + h / 30.0) % 12.0;
    let a = s * l.min(1.0 - l);
    let f = |n: f64| l - a * (-1.0f64).max((k(n) - 3.0).min((9.0 - k(n)).min(1.0)));
    [f(0.0) * 255.0, f(8.0) * 255.0, f(4.0) * 255.0]
}

fn luminance(c: [f64; 3]) -> f64 {
    let ch = |v: f64| {
        let v = v / 255.0;
        if v <= 0.03928 { v / 12.92 } else { ((v + 0.055) / 1.055).powf(2.4) }
    };
    0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])
}

fn contrast(a: [f64; 3], b: [f64; 3]) -> f64 {
    let (x, y) = (luminance(a), luminance(b));
    (x.max(y) + 0.05) / (x.min(y) + 0.05)
}

fn hex_color(c: [f64; 3]) -> String {
    format!("#{}", c.iter().map(|v| format!("{:02x}", v.round().clamp(0.0, 255.0) as u8)).collect::<String>())
}

pub fn compute_palette(rgba: &[u8]) -> Result<Value, String> {
    struct Bucket { r: f64, g: f64, b: f64, n: f64 }
    let mut buckets: std::collections::HashMap<u32, Bucket> = std::collections::HashMap::new();
    for px in rgba.chunks_exact(4) {
        if px[3] < 128 {
            continue;
        }
        let key = ((px[0] as u32 >> 4) << 8) | ((px[1] as u32 >> 4) << 4) | (px[2] as u32 >> 4);
        let b = buckets.entry(key).or_insert(Bucket { r: 0.0, g: 0.0, b: 0.0, n: 0.0 });
        b.r += px[0] as f64;
        b.g += px[1] as f64;
        b.b += px[2] as f64;
        b.n += 1.0;
    }
    struct Color { h: f64, s: f64, l: f64, n: f64 }
    let mut colors: Vec<Color> = buckets
        .values()
        .map(|b| {
            let (h, s, l) = rgb_to_hsl(b.r / b.n, b.g / b.n, b.b / b.n);
            Color { h, s, l, n: b.n }
        })
        .collect();
    if colors.is_empty() {
        return Err("Capa sem cores legiveis.".into());
    }
    // Same order as the JavaScript sort: ties keep their bucket order.
    colors.sort_by(|a, b| b.n.partial_cmp(&a.n).unwrap());
    let dominant = (colors[0].h, colors[0].s);
    let mut vivid: Vec<&Color> = colors.iter().filter(|c| c.s > 0.25 && c.l > 0.18 && c.l < 0.85).collect();
    vivid.sort_by(|a, b| (b.n * (0.4 + b.s)).partial_cmp(&(a.n * (0.4 + a.s))).unwrap());
    let gap = |a: f64, b: f64| (a - b).abs().min(360.0 - (a - b).abs());
    let first = vivid.first().map(|c| (c.h, c.s)).unwrap_or((dominant.0, dominant.1.max(0.55)));
    let second = vivid.iter().find(|c| gap(c.h, first.0) > 40.0).map(|c| (c.h, c.s)).unwrap_or(((first.0 + 150.0) % 360.0, first.1));
    let bg_hue = if dominant.1 > 0.12 { dominant.0 } else { first.0 };
    let bg_sat = (dominant.1 * 0.6).clamp(0.12, 0.45);
    let panel = hsl_to_rgb(bg_hue, bg_sat, 0.1);
    let readable = |(h, s): (f64, f64)| {
        let sat = s.clamp(0.5, 0.95);
        let mut l = 0.55;
        let mut rgb = hsl_to_rgb(h, sat, l);
        while contrast(rgb, panel) < 4.5 && l < 0.9 {
            l += 0.04;
            rgb = hsl_to_rgb(h, sat, l);
        }
        rgb
    };
    Ok(json!({
        "bg": hex_color(hsl_to_rgb(bg_hue, bg_sat, 0.06)), "panel": hex_color(panel),
        "text": hex_color(hsl_to_rgb(bg_hue, 0.12, 0.93)), "muted": hex_color(hsl_to_rgb(bg_hue, 0.12, 0.68)),
        "accent": hex_color(readable(first)), "second": hex_color(readable(second))
    }))
}

pub async fn cover_palette(state: &AppState, raw: &str) -> Result<Value, String> {
    const MAX_BYTES: usize = 6 * 1024 * 1024;
    if !is_public_image_url(raw) {
        return Err("Essa faixa nao tem capa online para tirar as cores.".into());
    }
    let res = state.http.get(raw).timeout(Duration::from_secs(10)).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("Capa indisponivel (HTTP {}).", res.status().as_u16()));
    }
    if !is_public_image_url(res.url().as_str()) {
        return Err("A capa redirecionou para um endereco nao permitido.".into());
    }
    if res.content_length().map(|l| l as usize > MAX_BYTES).unwrap_or(false) {
        return Err("Capa grande demais.".into());
    }
    let bytes = res.bytes().await.map_err(|e| e.to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err("Capa grande demais.".into());
    }
    let img = image::load_from_memory(&bytes).map_err(|_| "Nao foi possivel ler a imagem da capa.")?;
    let small = img.resize_exact(32, 32, image::imageops::FilterType::Triangle).to_rgba8();
    compute_palette(small.as_raw())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn palette_is_readable() {
        let mut px = Vec::new();
        for i in 0..1024 {
            px.extend_from_slice(if i % 3 == 0 { &[220, 40, 60, 255] } else { &[20, 30, 90, 255] });
        }
        let p = compute_palette(&px).unwrap();
        assert!(p["accent"].as_str().unwrap().starts_with('#'));
        assert_eq!(p["bg"].as_str().unwrap().len(), 7);
    }

    #[test]
    fn file_names() {
        assert_eq!(parse_file_name(Path::new("Daft Punk - One More Time.mp3")).0, "Daft Punk");
        assert_eq!(parse_file_name(Path::new("solo.mp3")), ("Arquivo local".into(), "solo".into()));
    }
}
