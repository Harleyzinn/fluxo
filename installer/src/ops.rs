// What installing and removing actually do. Per-user install: no admin rights needed.

use crate::payload::Reader;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

pub const APP_NAME: &str = "Fluxo Music";
pub const APP_EXE: &str = "Fluxo Music.exe";
pub const UNINSTALL_EXE: &str = "uninstall.exe";
pub const MANIFEST: &str = "install.json";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
#[cfg(windows)]
const UNINSTALL_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\FluxoMusic";
const DATA_ID: &str = "com.potato.fluxomusic";

#[derive(Clone, Default)]
pub struct Options {
    pub dir: PathBuf,
    pub desktop: bool,
    pub start_menu: bool,
    pub protocol: bool,
    pub startup: bool,
    pub wipe: bool,
}

impl Options {
    pub fn from_json(v: &Value) -> Self {
        let b = |k: &str| v.get(k).and_then(Value::as_bool).unwrap_or(false);
        let dir = v.get("dir").and_then(Value::as_str).map(str::trim).filter(|d| !d.is_empty()).map(PathBuf::from).unwrap_or_else(default_dir);
        Options { dir, desktop: b("desktop"), start_menu: b("startMenu"), protocol: b("protocol"), startup: b("startup"), wipe: b("wipe") }
    }
}

pub type Report<'a> = &'a mut dyn FnMut(f64, &str, &str);

pub fn default_dir() -> PathBuf {
    #[cfg(windows)]
    {
        dirs::data_local_dir().unwrap_or_else(|| PathBuf::from(r"C:\")).join("Programs").join(APP_NAME)
    }
    #[cfg(not(windows))]
    {
        dirs::data_local_dir().unwrap_or_else(std::env::temp_dir).join("fluxo-music-app")
    }
}

/// A folder the user picked that already holds other things gets its own subfolder,
/// so removing Fluxo never touches files that were there before.
pub fn resolve_target(dir: &Path) -> PathBuf {
    let has_other_files = std::fs::read_dir(dir).map(|mut r| r.next().is_some()).unwrap_or(false);
    if has_other_files && !dir.join(APP_EXE).exists() && !dir.join(MANIFEST).exists() {
        dir.join(APP_NAME)
    } else {
        dir.to_path_buf()
    }
}

#[cfg(windows)]
fn hidden(cmd: &mut std::process::Command) -> &mut std::process::Command {
    use std::os::windows::process::CommandExt;
    cmd.creation_flags(0x0800_0000)
}

fn close_running_app() {
    #[cfg(windows)]
    {
        let _ = hidden(std::process::Command::new("taskkill").args(["/F", "/T", "/IM", APP_EXE])).output();
        std::thread::sleep(std::time::Duration::from_millis(600));
    }
}

// ---------------------------------------------------------------- old Electron version

pub struct OldInstall {
    pub version: String,
    pub uninstaller: PathBuf,
    pub location: PathBuf,
}

/// The Electron build was installed by electron-builder under its own registry key.
pub fn find_old_install() -> Option<OldInstall> {
    #[cfg(windows)]
    {
        use winreg::enums::*;
        let hkcu = winreg::RegKey::predef(HKEY_CURRENT_USER);
        let uninstall = hkcu.open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall").ok()?;
        for name in uninstall.enum_keys().flatten() {
            if name == "FluxoMusic" {
                continue;
            }
            let Ok(key) = uninstall.open_subkey(&name) else { continue };
            let display: String = key.get_value("DisplayName").unwrap_or_default();
            if !display.starts_with(APP_NAME) {
                continue;
            }
            let command: String = key.get_value("UninstallString").unwrap_or_default();
            let exe = command.trim().trim_start_matches('"').split('"').next().unwrap_or("").trim().to_string();
            let location: String = key.get_value("InstallLocation").unwrap_or_default();
            if exe.is_empty() || !Path::new(&exe).exists() {
                continue;
            }
            let version: String = key.get_value("DisplayVersion").unwrap_or_default();
            let location = if location.is_empty() { Path::new(&exe).parent().map(Path::to_path_buf).unwrap_or_default() } else { PathBuf::from(location) };
            return Some(OldInstall { version, uninstaller: PathBuf::from(exe), location });
        }
        None
    }
    #[cfg(not(windows))]
    {
        None
    }
}

fn remove_old_install(old: &OldInstall) {
    #[cfg(windows)]
    {
        // "_?=" keeps the NSIS uninstaller in place so we can wait for it to finish.
        let _ = hidden(std::process::Command::new(&old.uninstaller).args(["/S", "/currentuser", &format!("_?={}", old.location.display())])).status();
        let _ = std::fs::remove_file(&old.uninstaller);
    }
    #[cfg(not(windows))]
    let _ = old;
}

// ---------------------------------------------------------------- registry and shortcuts

#[cfg(windows)]
fn shortcut(target: &Path, at: &Path) -> std::io::Result<()> {
    if let Some(parent) = at.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let mut link = mslnk::ShellLink::new(target).map_err(std::io::Error::other)?;
    link.set_working_dir(target.parent().map(|p| p.to_string_lossy().to_string()));
    link.set_icon_location(Some(target.to_string_lossy().to_string()));
    link.set_name(Some(APP_NAME.to_string()));
    link.create_lnk(at).map_err(std::io::Error::other)
}

fn desktop_link() -> Option<PathBuf> {
    dirs::desktop_dir().map(|d| d.join(format!("{APP_NAME}.lnk")))
}

fn start_menu_link() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(r"Microsoft\Windows\Start Menu\Programs").join(format!("{APP_NAME}.lnk")))
}

#[cfg(windows)]
fn dir_size(dir: &Path) -> u64 {
    std::fs::read_dir(dir)
        .map(|r| r.flatten().map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => dir_size(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        }).sum())
        .unwrap_or(0)
}

#[cfg(windows)]
fn register(dir: &Path, opts: &Options) -> std::io::Result<()> {
    use winreg::enums::*;
    let hkcu = winreg::RegKey::predef(HKEY_CURRENT_USER);
    let exe = dir.join(APP_EXE);
    let exe_s = exe.to_string_lossy().to_string();
    let (key, _) = hkcu.create_subkey(UNINSTALL_KEY)?;
    key.set_value("DisplayName", &APP_NAME)?;
    key.set_value("DisplayVersion", &VERSION)?;
    key.set_value("Publisher", &"Fluxo")?;
    key.set_value("DisplayIcon", &exe_s)?;
    key.set_value("InstallLocation", &dir.to_string_lossy().to_string())?;
    key.set_value("UninstallString", &format!("\"{}\"", dir.join(UNINSTALL_EXE).display()))?;
    key.set_value("URLInfoAbout", &"https://github.com/Harleyzinn/fluxo")?;
    key.set_value("EstimatedSize", &((dir_size(dir) / 1024) as u32))?;
    key.set_value("NoModify", &1u32)?;
    key.set_value("NoRepair", &1u32)?;

    if opts.protocol {
        let (proto, _) = hkcu.create_subkey(r"Software\Classes\fluxo")?;
        proto.set_value("", &"URL:Fluxo Music")?;
        proto.set_value("URL Protocol", &"")?;
        let (icon, _) = proto.create_subkey("DefaultIcon")?;
        icon.set_value("", &format!("\"{exe_s}\",0"))?;
        let (cmd, _) = proto.create_subkey(r"shell\open\command")?;
        cmd.set_value("", &format!("\"{exe_s}\" \"%1\""))?;
    }
    let (run, _) = hkcu.create_subkey(r"Software\Microsoft\Windows\CurrentVersion\Run")?;
    if opts.startup {
        run.set_value(APP_NAME, &format!("\"{exe_s}\" --autostart"))?;
    } else {
        let _ = run.delete_value(APP_NAME);
    }
    Ok(())
}

#[cfg(windows)]
fn unregister(dir: &Path) {
    use winreg::enums::*;
    let hkcu = winreg::RegKey::predef(HKEY_CURRENT_USER);
    let _ = hkcu.delete_subkey_all(UNINSTALL_KEY);
    let exe = dir.join(APP_EXE).to_string_lossy().to_lowercase();
    let ours = hkcu
        .open_subkey(r"Software\Classes\fluxo\shell\open\command")
        .and_then(|k| k.get_value::<String, _>(""))
        .map(|v| v.to_lowercase().contains(&exe))
        .unwrap_or(false);
    if ours {
        let _ = hkcu.delete_subkey_all(r"Software\Classes\fluxo");
    }
    if let Ok(run) = hkcu.open_subkey_with_flags(r"Software\Microsoft\Windows\CurrentVersion\Run", KEY_ALL_ACCESS) {
        let _ = run.delete_value(APP_NAME);
    }
}

// ---------------------------------------------------------------- install

pub fn install(payload: &[u8], opts: &Options, report: Report) -> Result<PathBuf, String> {
    if payload.is_empty() {
        return Err("Este instalador foi gerado sem os arquivos do app.".into());
    }
    let dir = resolve_target(&opts.dir);
    report(0.01, "Fechando o Fluxo", "");
    close_running_app();

    if let Some(old) = find_old_install() {
        report(0.03, "Trocando a versão antiga", &old.version);
        remove_old_install(&old);
    }

    report(0.05, "Copiando arquivos", "");
    std::fs::create_dir_all(&dir).map_err(|e| format!("Não foi possível criar a pasta {}: {e}", dir.display()))?;
    let reader = Reader::open(payload).map_err(|e| e.to_string())?;
    let total = reader.total().max(1) as f64;
    let mut last = 0.0;
    let files = reader
        .extract(&dir, |name, done| {
            let fraction = 0.05 + 0.85 * (done as f64 / total);
            if fraction - last >= 0.004 {
                last = fraction;
                report(fraction, "Copiando arquivos", name);
            }
        })
        .map_err(|e| {
            if e.kind() == std::io::ErrorKind::PermissionDenied {
                format!("Sem permissão para gravar em {}. Feche o Fluxo e tente de novo, ou escolha outra pasta.", dir.display())
            } else {
                format!("Falha ao copiar os arquivos: {e}")
            }
        })?;
    let manifest = json!({ "version": VERSION, "files": files, "desktop": opts.desktop, "startMenu": opts.start_menu });
    let _ = std::fs::write(dir.join(MANIFEST), serde_json::to_string_pretty(&manifest).unwrap_or_default());

    report(0.93, "Criando atalhos", "");
    #[cfg(windows)]
    {
        let exe = dir.join(APP_EXE);
        for (wanted, link) in [(opts.desktop, desktop_link()), (opts.start_menu, start_menu_link())] {
            let Some(link) = link else { continue };
            if wanted {
                let _ = shortcut(&exe, &link);
            } else {
                let _ = std::fs::remove_file(&link);
            }
        }
        report(0.97, "Registrando no Windows", "");
        register(&dir, opts).map_err(|e| format!("Falha ao registrar no Windows: {e}"))?;
    }
    report(1.0, "Pronto", "");
    Ok(dir)
}

// ---------------------------------------------------------------- uninstall

pub fn uninstall(dir: &Path, opts: &Options, report: Report) -> Result<(), String> {
    report(0.05, "Fechando o Fluxo", "");
    close_running_app();

    report(0.2, "Removendo atalhos", "");
    for link in [desktop_link(), start_menu_link()].into_iter().flatten() {
        let _ = std::fs::remove_file(link);
    }
    #[cfg(windows)]
    unregister(dir);

    report(0.35, "Apagando arquivos", "");
    let manifest: Value = std::fs::read_to_string(dir.join(MANIFEST)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    let files: Vec<String> = manifest.get("files").and_then(Value::as_array).map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default();
    let count = files.len().max(1) as f64;
    let self_exe = std::env::current_exe().ok();
    for (i, name) in files.iter().enumerate() {
        if name.split('/').any(|p| p == ".." || p.is_empty()) {
            continue;
        }
        let path = dir.join(name.replace('/', std::path::MAIN_SEPARATOR_STR));
        if Some(&path) != self_exe.as_ref() {
            let _ = std::fs::remove_file(&path);
        }
        report(0.35 + 0.4 * (i as f64 + 1.0) / count, "Apagando arquivos", name);
    }
    let _ = std::fs::remove_file(dir.join(MANIFEST));
    // Empty folders the app left (yt-dlp-bin), never anything with the user's files.
    for sub in ["yt-dlp-bin"] {
        let _ = std::fs::remove_dir(dir.join(sub));
    }

    if opts.wipe {
        report(0.85, "Apagando seus dados", "");
        let mut targets = vec![];
        if let Some(d) = dirs::data_dir() {
            targets.push(d.join(DATA_ID));
            targets.push(d.join("fluxo-music"));
        }
        if let Some(d) = dirs::data_local_dir() {
            targets.push(d.join(DATA_ID));
        }
        for t in targets {
            let _ = std::fs::remove_dir_all(t);
        }
    }
    report(1.0, "Pronto", "");
    Ok(())
}

/// The running uninstaller cannot delete itself: a hidden shell does it a moment after exit,
/// then removes the folder only if it is empty.
pub fn schedule_self_delete(dir: &Path) {
    #[cfg(windows)]
    {
        let exe = dir.join(UNINSTALL_EXE);
        let script = format!(
            "ping -n 3 127.0.0.1 >nul & del /f /q \"{}\" & rmdir \"{}\"",
            exe.display(),
            dir.display()
        );
        let _ = hidden(std::process::Command::new("cmd").args(["/C", &script])).spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = std::fs::remove_file(dir.join(UNINSTALL_EXE));
        let _ = std::fs::remove_dir(dir);
    }
}

pub fn launch(dir: &Path) {
    let exe = dir.join(if cfg!(windows) { APP_EXE } else { "fluxo-music" });
    let _ = std::process::Command::new(exe).current_dir(dir).spawn();
}
