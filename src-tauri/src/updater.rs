// Auto-update: reads latest.yml from the newest GitHub release (the same file the 3.9
// Electron apps read), downloads the setup, checks its SHA-512 and runs it with
// --updated, which installs without asking and reopens the app.

use crate::state::AppState;
use serde_json::json;
use std::sync::Arc;
use std::time::Duration;

const RELEASES: &str = "https://github.com/Harleyzinn/fluxo/releases/latest/download/";

#[derive(Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub path: String,
    pub sha512: String,
    pub size: u64,
}

/// The few keys of electron-builder's latest.yml that matter here.
pub fn parse_latest(yml: &str) -> Option<Release> {
    let mut version = String::new();
    let mut path = String::new();
    let mut sha512 = String::new();
    let mut size = 0u64;
    for line in yml.lines() {
        let top = !line.starts_with(' ') && !line.starts_with('-');
        let t = line.trim().trim_start_matches("- ").trim();
        let Some((key, value)) = t.split_once(':') else { continue };
        let value = value.trim().trim_matches('\'').trim_matches('"').to_string();
        match key.trim() {
            "version" if top => version = value,
            "path" if top => path = value,
            "sha512" if top || sha512.is_empty() => sha512 = value,
            "size" => size = value.parse().unwrap_or(size),
            _ => {}
        }
    }
    let safe = !path.is_empty() && !path.contains('/') && !path.contains('\\') && !path.contains("..") && path.to_ascii_lowercase().ends_with(".exe");
    (!version.is_empty() && safe && !sha512.is_empty()).then_some(Release { version, path, sha512, size })
}

fn parts(v: &str) -> Vec<u64> {
    v.trim().trim_start_matches('v').split(['.', '-']).take(3).map(|p| p.parse().unwrap_or(0)).collect()
}

pub fn is_newer(candidate: &str, current: &str) -> bool {
    parts(candidate) > parts(current)
}

fn installed_copy() -> bool {
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("install.json").exists())).unwrap_or(false)
}

fn message(state: &AppState, text: &str) {
    state.emit("update-message", json!(text));
}

pub async fn run(state: Arc<AppState>) {
    // Only an installed Windows copy updates itself (not a dev build or a loose exe).
    if !cfg!(windows) || !installed_copy() {
        return;
    }
    tokio::time::sleep(Duration::from_secs(5)).await;
    if let Err(e) = check(&state).await {
        crate::library::record_error(&state, "updater", &e, "");
        state.emit("update-error", json!("Nao foi possivel concluir a atualizacao. Sua versao atual continua disponivel."));
    }
}

async fn check(state: &AppState) -> Result<(), String> {
    let res = state.http.get(format!("{RELEASES}latest.yml")).timeout(Duration::from_secs(20)).send().await;
    let Ok(res) = res else { return Ok(()) }; // offline: try again next time
    if !res.status().is_success() {
        return Ok(());
    }
    let text = res.text().await.unwrap_or_default();
    let Some(release) = parse_latest(&text) else { return Ok(()) };
    if !is_newer(&release.version, env!("CARGO_PKG_VERSION")) {
        return Ok(());
    }

    message(state, "NOVA ATUALIZAÇÃO ENCONTRADA. INICIANDO DOWNLOAD...");
    let dir = std::env::temp_dir().join("fluxo-update");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join(&release.path);

    let mut res = state
        .http
        .get(format!("{RELEASES}{}", release.path))
        .timeout(Duration::from_secs(30 * 60))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("download {}", res.status()));
    }
    let total = res.content_length().unwrap_or(release.size).max(1);
    let mut data: Vec<u8> = Vec::with_capacity(total as usize);
    let mut last = -1i64;
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        data.extend_from_slice(&chunk);
        let percent = (data.len() as f64 * 100.0 / total as f64).min(100.0);
        if percent as i64 != last {
            last = percent as i64;
            state.emit("update-progress", json!(percent));
        }
    }

    use base64::Engine;
    use sha2::Digest;
    let digest = base64::engine::general_purpose::STANDARD.encode(sha2::Sha512::digest(&data));
    if digest != release.sha512 {
        return Err("sha512 do instalador nao confere".into());
    }
    std::fs::write(&file, &data).map_err(|e| e.to_string())?;

    message(state, "DOWNLOAD CONCLUÍDO! REINICIANDO O SISTEMA...");
    tokio::time::sleep(Duration::from_secs(3)).await;
    std::process::Command::new(&file).arg("--updated").spawn().map_err(|e| e.to_string())?;
    if let Some(app) = state.app.get() {
        state.desktop.lock().unwrap().quitting = true;
        app.exit(0);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_latest_yml() {
        let yml = "version: 4.0.1\nfiles:\n  - url: Fluxo-Music-Setup-4.0.1.exe\n    sha512: AAA==\n    size: 123\npath: Fluxo-Music-Setup-4.0.1.exe\nsha512: AAA==\nreleaseDate: '2026-12-18T18:46:08.415Z'\n";
        let r = parse_latest(yml).unwrap();
        assert_eq!(r, Release { version: "4.0.1".into(), path: "Fluxo-Music-Setup-4.0.1.exe".into(), sha512: "AAA==".into(), size: 123 });
        assert!(parse_latest("version: 9.0.0\npath: ../evil.exe\nsha512: x\n").is_none());
        assert!(is_newer("4.0.1", "4.0.0"));
        assert!(is_newer("4.10.0", "4.9.9"));
        assert!(!is_newer("4.0.0", "4.0.0"));
        assert!(!is_newer("3.9.41", "4.0.0"));
    }
}
