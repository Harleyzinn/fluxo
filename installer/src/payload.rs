// The files the installer carries: one zstd stream with a small header.
//   "FLXP1" | u32 count | count x (u16 name length, name, u64 size) | file bytes in order

use std::io::{Read, Write};

const MAGIC: &[u8; 5] = b"FLXP1";

pub struct Entry {
    pub name: String,
    pub size: u64,
}

pub fn pack(files: &[(String, std::path::PathBuf)], out: &std::path::Path, level: i32) -> std::io::Result<u64> {
    let file = std::fs::File::create(out)?;
    let mut enc = zstd::stream::Encoder::new(file, level)?;
    enc.long_distance_matching(true)?;
    enc.window_log(27)?;
    let workers = std::thread::available_parallelism().map(|n| n.get() as u32).unwrap_or(1);
    let _ = enc.multithread(workers);
    enc.write_all(MAGIC)?;
    enc.write_all(&(files.len() as u32).to_le_bytes())?;
    let mut total = 0u64;
    for (name, path) in files {
        let size = std::fs::metadata(path)?.len();
        total += size;
        enc.write_all(&(name.len() as u16).to_le_bytes())?;
        enc.write_all(name.as_bytes())?;
        enc.write_all(&size.to_le_bytes())?;
    }
    for (_, path) in files {
        std::io::copy(&mut std::fs::File::open(path)?, &mut enc)?;
    }
    enc.finish()?;
    Ok(total)
}

pub struct Reader<'a> {
    dec: zstd::stream::Decoder<'static, std::io::BufReader<&'a [u8]>>,
    pub entries: Vec<Entry>,
}

impl<'a> Reader<'a> {
    pub fn open(data: &'a [u8]) -> std::io::Result<Self> {
        let mut dec = zstd::stream::Decoder::new(data)?;
        dec.window_log_max(27)?;
        let mut magic = [0u8; 5];
        dec.read_exact(&mut magic)?;
        if &magic != MAGIC {
            return Err(std::io::Error::other("pacote do instalador corrompido"));
        }
        let mut n = [0u8; 4];
        dec.read_exact(&mut n)?;
        let mut entries = Vec::new();
        for _ in 0..u32::from_le_bytes(n) {
            let mut len = [0u8; 2];
            dec.read_exact(&mut len)?;
            let mut name = vec![0u8; u16::from_le_bytes(len) as usize];
            dec.read_exact(&mut name)?;
            let mut size = [0u8; 8];
            dec.read_exact(&mut size)?;
            let name = String::from_utf8(name).map_err(|_| std::io::Error::other("nome invalido no pacote"))?;
            // Names are relative paths with forward slashes; nothing may climb out of the folder.
            if name.is_empty() || name.starts_with('/') || name.contains('\\') || name.split('/').any(|p| p == ".." || p.is_empty() || p.contains(':')) {
                return Err(std::io::Error::other("caminho invalido no pacote"));
            }
            entries.push(Entry { name, size: u64::from_le_bytes(size) });
        }
        Ok(Reader { dec, entries })
    }

    pub fn total(&self) -> u64 {
        self.entries.iter().map(|e| e.size).sum()
    }

    /// Writes every file under `dir`, calling `progress(name, bytes_done)` as it goes.
    pub fn extract(mut self, dir: &std::path::Path, mut progress: impl FnMut(&str, u64)) -> std::io::Result<Vec<String>> {
        let mut done = 0u64;
        let mut buf = vec![0u8; 1 << 20];
        let mut written = Vec::new();
        for entry in &self.entries {
            let target = dir.join(entry.name.replace('/', std::path::MAIN_SEPARATOR_STR));
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut out = std::io::BufWriter::new(std::fs::File::create(&target)?);
            let mut left = entry.size;
            while left > 0 {
                let chunk = left.min(buf.len() as u64) as usize;
                self.dec.read_exact(&mut buf[..chunk])?;
                out.write_all(&buf[..chunk])?;
                left -= chunk as u64;
                done += chunk as u64;
                progress(&entry.name, done);
            }
            out.flush()?;
            written.push(entry.name.clone());
        }
        Ok(written)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip() {
        let dir = std::env::temp_dir().join(format!("fluxo-pack-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.txt"), b"hello").unwrap();
        std::fs::write(dir.join("b.bin"), vec![9u8; 3_000_000]).unwrap();
        let out = dir.join("p.zst");
        pack(&[("a.txt".into(), dir.join("a.txt")), ("sub/b.bin".into(), dir.join("b.bin"))], &out, 3).unwrap();
        let data = std::fs::read(&out).unwrap();
        let reader = Reader::open(&data).unwrap();
        assert_eq!(reader.total(), 3_000_005);
        let dest = dir.join("dest");
        let names = reader.extract(&dest, |_, _| {}).unwrap();
        assert_eq!(names, vec!["a.txt", "sub/b.bin"]);
        assert_eq!(std::fs::read(dest.join("sub").join("b.bin")).unwrap().len(), 3_000_000);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
