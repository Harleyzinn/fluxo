// fluxo-pack <out.zst> <name=path>... : builds the payload the setup embeds.

fn main() {
    let mut args = std::env::args().skip(1);
    let Some(out) = args.next() else {
        eprintln!("uso: fluxo-pack <saida> <nome=caminho>...");
        std::process::exit(2);
    };
    let files: Vec<(String, std::path::PathBuf)> = args
        .map(|a| {
            let (name, path) = a.split_once('=').unwrap_or_else(|| panic!("argumento sem '=': {a}"));
            (name.to_string(), std::path::PathBuf::from(path))
        })
        .collect();
    if let Err(e) = fluxo_installer::payload::pack(&files, std::path::Path::new(&out), 19) {
        eprintln!("falha: {e}");
        std::process::exit(1);
    }
    let size = std::fs::metadata(&out).map(|m| m.len()).unwrap_or(0);
    println!("payload: {} arquivos, {:.1} MB", files.len(), size as f64 / 1048576.0);
}
