// Runs the bundled yt-dlp (with Deno as its JavaScript runtime) as a hidden child process.

use std::path::PathBuf;
use std::time::Duration;
use tokio::process::Command;

pub struct YtDlp {
    pub binary: PathBuf,
    pub js_runtime: PathBuf,
}

/// The two extractor setups the Electron version tried, in order.
pub const EXTRACTOR_ATTEMPTS: [&str; 2] = [
    "youtube:skip=translated_subs",
    "youtube:player_client=web_safari;skip=translated_subs",
];

#[derive(Debug)]
pub struct YtDlpError(pub String);

impl std::fmt::Display for YtDlpError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl YtDlp {
    pub fn locate(resource_dir: Option<PathBuf>) -> Self {
        let exe = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
        let deno = if cfg!(windows) { "deno.exe" } else { "deno" };
        let mut dirs: Vec<PathBuf> = Vec::new();
        if let Some(dir) = resource_dir {
            dirs.push(dir.join("yt-dlp-bin"));
        }
        if let Ok(current) = std::env::current_exe() {
            if let Some(parent) = current.parent() {
                dirs.push(parent.join("yt-dlp-bin"));
            }
        }
        // Development checkout: the binaries the Electron build already downloads.
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
        dirs.push(root.join("dist-tauri").join("bin"));
        dirs.push(root.join("node_modules").join("yt-dlp-exec").join("bin"));

        let find = |name: &str| {
            dirs.iter().map(|d| d.join(name)).find(|p| p.exists()).unwrap_or_else(|| dirs[0].join(name))
        };
        let mut js_runtime = find(deno);
        if !js_runtime.exists() {
            js_runtime = root.join("vendor").join("deno").join(deno);
        }
        YtDlp { binary: find(exe), js_runtime }
    }

    pub fn exists(&self) -> bool {
        self.binary.exists()
    }

    fn base_args(&self) -> Vec<String> {
        let mut args = vec!["--ignore-config".to_string()];
        if self.js_runtime.exists() {
            args.push("--js-runtimes".into());
            args.push(format!("deno:{}", self.js_runtime.display()));
        }
        args.extend(["--socket-timeout", "10", "--retries", "1", "--extractor-retries", "1"].map(String::from));
        args
    }

    /// Runs yt-dlp and returns stdout. `args` come after the shared flags; the target is last.
    pub async fn run(&self, target: &str, args: &[String], timeout: Duration) -> Result<String, YtDlpError> {
        if !self.exists() {
            return Err(YtDlpError("yt-dlp nao foi encontrado no pacote do Fluxo.".into()));
        }
        let mut cmd = Command::new(&self.binary);
        cmd.args(self.base_args()).args(args).arg("--").arg(target);
        cmd.kill_on_drop(true).stdin(std::process::Stdio::null());
        #[cfg(windows)]
        {
            // CREATE_NO_WINDOW: no console window flashes for each lookup.
            cmd.creation_flags(0x0800_0000);
        }
        let output = tokio::time::timeout(timeout, cmd.output())
            .await
            .map_err(|_| YtDlpError("yt-dlp demorou demais para responder.".into()))?
            .map_err(|e| YtDlpError(format!("Nao foi possivel iniciar o yt-dlp: {e}")))?;
        if output.status.success() {
            Ok(String::from_utf8_lossy(&output.stdout).to_string())
        } else {
            let stderr = String::from_utf8_lossy(&output.stderr).to_string();
            let stdout = String::from_utf8_lossy(&output.stdout).to_string();
            // --ignore-errors runs still print usable JSON on stdout.
            if !stdout.trim().is_empty() && args.iter().any(|a| a == "--ignore-errors") {
                return Ok(stdout);
            }
            Err(YtDlpError(if stderr.trim().is_empty() { format!("yt-dlp saiu com {}", output.status) } else { stderr }))
        }
    }

    /// Same as `run`, retrying once per extractor setup.
    pub async fn run_with_fallback(&self, target: &str, args: &[String], timeout: Duration) -> Result<String, YtDlpError> {
        let mut last = YtDlpError("yt-dlp falhou em todos os extractors.".into());
        for attempt in EXTRACTOR_ATTEMPTS {
            let mut full = args.to_vec();
            full.push("--extractor-args".into());
            full.push(attempt.into());
            match self.run(target, &full, timeout).await {
                Ok(out) => return Ok(out),
                Err(e) => last = e,
            }
        }
        Err(last)
    }

    pub async fn version(&self) -> Result<String, YtDlpError> {
        if !self.exists() {
            return Err(YtDlpError("yt-dlp nao encontrado no pacote.".into()));
        }
        let mut cmd = Command::new(&self.binary);
        cmd.arg("--version").kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000);
        let out = tokio::time::timeout(Duration::from_secs(12), cmd.output())
            .await
            .map_err(|_| YtDlpError("timeout".into()))?
            .map_err(|e| YtDlpError(e.to_string()))?;
        if out.status.success() {
            Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
        } else {
            Err(YtDlpError(String::from_utf8_lossy(&out.stderr).chars().take(600).collect()))
        }
    }
}

pub fn strings(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| s.to_string()).collect()
}
