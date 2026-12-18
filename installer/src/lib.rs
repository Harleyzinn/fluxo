// Fluxo Music setup and uninstall: a frameless window with a web page (the system
// WebView2) for the interface and Rust doing the work.

pub mod ops;
pub mod payload;

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

const UI: &str = include_str!(concat!(env!("OUT_DIR"), "/ui.html"));

#[derive(Clone, Copy, PartialEq)]
pub enum Mode {
    Install,
    Uninstall,
}

enum UserEvent {
    Ipc(String),
    Js(Value),
    Finished(Option<PathBuf>),
}

fn window_icon() -> Option<tao::window::Icon> {
    let rgba = include_bytes!("../res/icon64.rgba").to_vec();
    tao::window::Icon::from_rgba(rgba, 64, 64).ok()
}

#[cfg(windows)]
fn pick_folder(start: &std::path::Path) -> Option<PathBuf> {
    let mut dialog = rfd::FileDialog::new().set_title("Onde instalar o Fluxo Music");
    if let Some(p) = start.ancestors().find(|p| p.is_dir()) {
        dialog = dialog.set_directory(p);
    }
    dialog.pick_folder()
}

// The Linux build exists only to test the interface; it uses the GTK chooser through zenity if present.
#[cfg(not(windows))]
fn pick_folder(start: &std::path::Path) -> Option<PathBuf> {
    let out = std::process::Command::new("zenity")
        .args(["--file-selection", "--directory", "--filename", &start.to_string_lossy()])
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!text.is_empty()).then(|| PathBuf::from(text))
}

fn send(proxy: &EventLoopProxy<UserEvent>, value: Value) {
    let _ = proxy.send_event(UserEvent::Js(value));
}

pub fn run(mode: Mode, payload: &'static [u8]) {
    let install_dir: PathBuf = match mode {
        Mode::Install => ops::default_dir(),
        Mode::Uninstall => std::env::current_exe().ok().and_then(|p| p.parent().map(PathBuf::from)).unwrap_or_else(ops::default_dir),
    };
    let payload_size = payload.len();
    let old = if mode == Mode::Install { ops::find_old_install() } else { None };
    let init = json!({
        "mode": if mode == Mode::Install { "install" } else { "uninstall" },
        "defaultDir": install_dir.to_string_lossy(),
        "version": ops::VERSION,
        "payloadSize": payload_size,
        // The 3.9 auto-updater (electron-updater) runs the new setup with --updated (and /S
        // when silent): then it installs straight away with the defaults and reopens the app.
        "auto": mode == Mode::Install && std::env::args().skip(1).any(|a| a == "--updated" || a.eq_ignore_ascii_case("/S")),
        "oldVersion": old.as_ref().map(|o| if o.version.is_empty() { "antigo".to_string() } else { o.version.clone() }),
    });

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let mut builder = WindowBuilder::new();
    if let Some(monitor) = event_loop.primary_monitor() {
        let scale = monitor.scale_factor();
        let screen = monitor.size().to_logical::<f64>(scale);
        let origin = monitor.position().to_logical::<f64>(scale);
        builder = builder.with_position(tao::dpi::LogicalPosition::new(
            origin.x + ((screen.width - 920.0) / 2.0).max(0.0),
            origin.y + ((screen.height - 580.0) / 2.0).max(0.0),
        ));
    }
    let window = builder
        .with_title(if mode == Mode::Install { "Instalar Fluxo Music" } else { "Remover Fluxo Music" })
        .with_decorations(false)
        .with_transparent(true)
        .with_resizable(false)
        .with_inner_size(LogicalSize::new(920.0, 580.0))
        .with_window_icon(window_icon())
        .build(&event_loop)
        .expect("janela do instalador");
    let ipc_proxy = proxy.clone();
    let builder = WebViewBuilder::new()
        .with_transparent(true)
        .with_background_color((0, 0, 0, 0))
        .with_initialization_script(&format!("window.__SETUP_INIT__ = {init};"))
        .with_html(UI)
        .with_devtools(cfg!(debug_assertions))
        .with_ipc_handler(move |req| {
            let _ = ipc_proxy.send_event(UserEvent::Ipc(req.body().clone()));
        });
    #[cfg(not(target_os = "linux"))]
    let webview = builder.build(&window);
    #[cfg(target_os = "linux")]
    let webview = {
        use tao::platform::unix::WindowExtUnix;
        use wry::WebViewBuilderExtUnix;
        builder.build_gtk(window.default_vbox().expect("gtk vbox"))
    };
    let webview = match webview {
        Ok(w) => w,
        Err(e) => {
            #[cfg(windows)]
            {
                let _ = rfd::MessageDialog::new()
                    .set_title("Fluxo Music")
                    .set_description(format!("O Windows precisa do Microsoft Edge WebView2 para abrir o instalador.\n\n{e}"))
                    .show();
            }
            eprintln!("webview: {e}");
            return;
        }
    };

    let busy = Arc::new(AtomicBool::new(false));
    let mut finished_dir: Option<PathBuf> = None;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                if !busy.load(Ordering::SeqCst) {
                    *control_flow = ControlFlow::Exit;
                }
            }
            Event::UserEvent(UserEvent::Js(value)) => {
                let _ = webview.evaluate_script(&format!("window.__setup && window.__setup.on({value})"));
            }
            Event::UserEvent(UserEvent::Finished(dir)) => {
                busy.store(false, Ordering::SeqCst);
                finished_dir = dir;
            }
            Event::UserEvent(UserEvent::Ipc(raw)) => {
                let msg: Value = serde_json::from_str(&raw).unwrap_or_default();
                match msg.get("cmd").and_then(Value::as_str).unwrap_or("") {
                    "drag" => {
                        let _ = window.drag_window();
                    }
                    "minimize" => window.set_minimized(true),
                    "close" => {
                        if !busy.load(Ordering::SeqCst) {
                            if mode == Mode::Uninstall && finished_dir.is_some() {
                                ops::schedule_self_delete(finished_dir.as_ref().unwrap());
                            }
                            *control_flow = ControlFlow::Exit;
                        }
                    }
                    "browse" => {
                        let start = msg.get("dir").and_then(Value::as_str).map(PathBuf::from).unwrap_or_else(ops::default_dir);
                        if let Some(picked) = pick_folder(&start) {
                            send(&proxy, json!({ "type": "browse", "dir": ops::resolve_target(&picked).to_string_lossy() }));
                        }
                    }
                    "launch" => {
                        if let Some(dir) = &finished_dir {
                            ops::launch(dir);
                        }
                        *control_flow = ControlFlow::Exit;
                    }
                    cmd @ ("install" | "uninstall") => {
                        if busy.swap(true, Ordering::SeqCst) {
                            return;
                        }
                        let opts = ops::Options::from_json(msg.get("options").unwrap_or(&Value::Null));
                        let proxy = proxy.clone();
                        let dir = install_dir.clone();
                        let uninstalling = cmd == "uninstall";
                        std::thread::spawn(move || {
                            let p2 = proxy.clone();
                            let mut report = move |fraction: f64, phase: &str, file: &str| {
                                send(&p2, json!({ "type": "progress", "fraction": fraction, "phase": phase, "file": file }));
                            };
                            let result = if uninstalling {
                                ops::uninstall(&dir, &opts, &mut report).map(|_| dir.clone())
                            } else {
                                ops::install(payload, &opts, &mut report)
                            };
                            match result {
                                Ok(done_dir) => {
                                    let _ = proxy.send_event(UserEvent::Finished(Some(done_dir)));
                                    send(&proxy, json!({ "type": "done", "wiped": opts.wipe }));
                                }
                                Err(message) => {
                                    let _ = proxy.send_event(UserEvent::Finished(None));
                                    send(&proxy, json!({ "type": "error", "message": message }));
                                }
                            }
                        });
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    });
}
