// Builds the installer page: embeds the app's own fonts and the palettes of its themes,
// and points the setup binary at the payload made by fluxo-pack (or an empty one).

use base64::Engine;
use std::path::PathBuf;

fn main() {
    let manifest = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").unwrap());
    let root = manifest.join("..");
    let out = PathBuf::from(std::env::var("OUT_DIR").unwrap());

    let font = |file: &str, family: &str, weight: u16| {
        let path = root.join("fonts").join(file);
        println!("cargo:rerun-if-changed={}", path.display());
        let data = std::fs::read(&path).unwrap_or_default();
        format!(
            "@font-face{{font-family:'{family}';font-weight:{weight};font-style:normal;src:url(data:font/woff2;base64,{}) format('woff2');}}\n",
            base64::engine::general_purpose::STANDARD.encode(data)
        )
    };
    let fonts = [
        font("orbitron-latin-700-normal.woff2", "Orbitron", 700),
        font("outfit-latin-400-normal.woff2", "Outfit", 400),
        font("outfit-latin-700-normal.woff2", "Outfit", 700),
        font("outfit-latin-ext-400-normal.woff2", "Outfit", 400),
    ]
    .concat();

    // Theme palettes (themes-meta.js) with their names (themes-registry.js).
    let meta = std::fs::read_to_string(root.join("themes-meta.js")).unwrap_or_default();
    let registry = std::fs::read_to_string(root.join("themes-registry.js")).unwrap_or_default();
    println!("cargo:rerun-if-changed={}", root.join("themes-meta.js").display());
    println!("cargo:rerun-if-changed={}", root.join("themes-registry.js").display());
    let meta_re = regex::Regex::new(r"(?m)^\s+([a-z0-9]+): (\{.*\}),?$").unwrap();
    let name_re = regex::Regex::new(r"id: '([a-z0-9]+)', name: '([^']+)'").unwrap();
    let names: std::collections::HashMap<String, String> =
        name_re.captures_iter(&registry).map(|c| (c[1].to_string(), c[2].to_string())).collect();
    let mut themes = Vec::new();
    for cap in meta_re.captures_iter(&meta) {
        let id = cap[1].to_string();
        let Ok(colors) = serde_json::from_str::<serde_json::Value>(&cap[2]) else { continue };
        let name = names.get(&id).cloned().unwrap_or_else(|| if id == "default" { "Fluxo".into() } else { id.clone() });
        let pick = |k: &str| colors.get(k).and_then(|v| v.as_str()).unwrap_or("#000000").to_string();
        themes.push(serde_json::json!({
            "id": id, "name": name, "bg": pick("bg"), "panel": pick("panel"),
            "accent": pick("accent"), "second": pick("second"), "text": pick("text")
        }));
    }

    let ui_path = manifest.join("ui").join("index.html");
    println!("cargo:rerun-if-changed={}", ui_path.display());
    let html = std::fs::read_to_string(&ui_path)
        .unwrap()
        .replace("/*FONTS*/", &fonts)
        .replace("/*THEMES*/[]", &serde_json::to_string(&themes).unwrap().replace("</", "<\\/"));
    std::fs::write(out.join("ui.html"), html).unwrap();

    println!("cargo:rerun-if-env-changed=FLUXO_PAYLOAD");
    let payload = match std::env::var("FLUXO_PAYLOAD") {
        Ok(p) if !p.is_empty() => PathBuf::from(p),
        _ => {
            let empty = out.join("empty-payload.bin");
            std::fs::write(&empty, b"").unwrap();
            empty
        }
    };
    println!("cargo:rerun-if-changed={}", payload.display());
    println!("cargo:rustc-env=FLUXO_PAYLOAD_PATH={}", payload.display());

    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        // Icon, version and manifest (asInvoker: no UAC prompt for a per-user install).
        let res_dir = manifest.join("res");
        let rc = res_dir.join("setup.rc");
        for f in ["setup.rc", "app.manifest"] {
            println!("cargo:rerun-if-changed={}", res_dir.join(f).display());
        }
        let msvc = std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc");
        let compiled = out.join(if msvc { "resources.res" } else { "resources.o" });
        // llvm-rc ships with LLVM (and cargo-xwin setups); rc.exe with Visual Studio.
        let tools: Vec<String> = if msvc {
            std::env::var("FLUXO_RC").map(|t| vec![t]).unwrap_or_else(|_| vec!["llvm-rc".into(), r"C:\Program Files\LLVM\bin\llvm-rc.exe".into(), "rc".into()])
        } else {
            vec![std::env::var("FLUXO_WINDRES").unwrap_or_else(|_| "x86_64-w64-mingw32-windres".into()), "windres".into()]
        };
        let ok = tools.iter().any(|tool| {
            let mut cmd = std::process::Command::new(tool);
            cmd.current_dir(&res_dir);
            if msvc {
                cmd.args(["/nologo", "/fo"]).arg(&compiled).arg(&rc);
            } else {
                cmd.arg(&rc).args(["-O", "coff", "-o"]).arg(&compiled);
            }
            cmd.status().map(|s| s.success()).unwrap_or(false)
        });
        if ok {
            println!("cargo:rustc-link-arg-bins={}", compiled.display());
        } else {
            println!("cargo:warning=sem compilador de recursos: o instalador sai sem ícone nem manifesto");
        }
    }
}
