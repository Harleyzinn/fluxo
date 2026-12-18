// Brings playlists, settings and history over from the Electron version.
// Electron kept them in Chromium's localStorage (a LevelDB folder under
// %APPDATA%\fluxo-music) for the file:// page. The Rust build serves the page from
// another origin, so on its first start it reads that folder once and hands the
// entries to the page, which writes them into its own localStorage.

use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

const ORIGIN_PREFIX: &[u8] = b"_file://\x00";
const DONE_FLAG: &str = "electron-migrado.txt";

pub fn electron_storage_dir() -> Option<PathBuf> {
    let base = dirs::config_dir()?; // %APPDATA% on Windows, ~/.config on Linux
    let dir = base.join("fluxo-music").join("Local Storage").join("leveldb");
    dir.is_dir().then_some(dir)
}

/// Chromium stores each key and value with a leading byte: 0 = UTF-16LE, 1 = Latin-1.
fn decode(bytes: &[u8]) -> Option<String> {
    let (kind, rest) = bytes.split_first()?;
    match kind {
        0 => {
            if rest.len() % 2 != 0 {
                return None;
            }
            let units: Vec<u16> = rest.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            String::from_utf16(&units).ok()
        }
        1 => Some(rest.iter().map(|&b| b as char).collect()),
        _ => None,
    }
}

fn copy_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        // The lock file belongs to a running Electron; the copy needs its own.
        if name == "LOCK" || !entry.file_type()?.is_file() {
            continue;
        }
        std::fs::copy(entry.path(), to.join(name))?;
    }
    Ok(())
}

/// Reads every localStorage entry of the old file:// page.
pub fn read_entries(dir: &Path) -> Result<Map<String, Value>, String> {
    // Work on a copy: the original may be locked by an Electron still running.
    let copy = std::env::temp_dir().join(format!("fluxo-migracao-{}", crate::util::random_hex(6)));
    copy_dir(dir, &copy).map_err(|e| e.to_string())?;
    let result = (|| {
        let mut options = rusty_leveldb::Options::default();
        options.create_if_missing = false;
        let mut db = rusty_leveldb::DB::open(&copy, options).map_err(|e| e.to_string())?;
        let mut iter = db.new_iter().map_err(|e| e.to_string())?;
        let mut entries = Map::new();
        use rusty_leveldb::LdbIterator;
        while let Some((key, value)) = iter.next() {
            let Some(raw_key) = key.strip_prefix(ORIGIN_PREFIX) else { continue };
            if let (Some(k), Some(v)) = (decode(raw_key), decode(&value)) {
                entries.insert(k, Value::String(v));
            }
        }
        Ok(entries)
    })();
    let _ = std::fs::remove_dir_all(&copy);
    result
}

pub fn take(user_data: &Path) -> Value {
    if user_data.join(DONE_FLAG).exists() {
        return json!({ "entries": {} });
    }
    let Some(dir) = electron_storage_dir() else { return json!({ "entries": {} }) };
    match read_entries(&dir) {
        Ok(entries) => json!({ "entries": entries }),
        Err(error) => json!({ "entries": {}, "error": error }),
    }
}

pub fn mark_done(user_data: &Path, count: usize) {
    let _ = std::fs::create_dir_all(user_data);
    let _ = std::fs::write(
        user_data.join(DONE_FLAG),
        format!("{} itens trazidos da versao Electron em {}\n", count, crate::util::iso_now()),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_both_encodings() {
        assert_eq!(decode(&[1, b'a', b'b']).as_deref(), Some("ab"));
        let utf16: Vec<u8> = std::iter::once(0u8).chain("Ação".encode_utf16().flat_map(|u| u.to_le_bytes())).collect();
        assert_eq!(decode(&utf16).as_deref(), Some("Ação"));
    }

    /// FLUXO_ELECTRON_LEVELDB=<pasta leveldb de um Electron real> cargo test -- --ignored electron
    #[test]
    #[ignore]
    fn electron_real_storage() {
        let dir = std::env::var("FLUXO_ELECTRON_LEVELDB").expect("defina FLUXO_ELECTRON_LEVELDB");
        let entries = read_entries(Path::new(&dir)).unwrap();
        println!("{entries:?}");
        assert_eq!(entries.get("plain").and_then(Value::as_str), Some("abc"));
        assert!(entries.get("fluxo_playlists").and_then(Value::as_str).unwrap().contains("Ação 🎵"));
    }
}
