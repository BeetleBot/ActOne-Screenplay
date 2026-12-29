use super::{ArchiveLimits, archive_too_large};
use std::{
    collections::HashMap,
    fs::{self, File},
    io::{self, BufReader, Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
};
use unicode_normalization::UnicodeNormalization;
use zip::{
    ZipArchive,
    read::{ArchiveOffset, Config},
};

fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message.to_owned())
}

// ZIP offsets are relative to the payload, including for archives with a leading marker.
struct Payload {
    file: File,
    start: u64,
    len: u64,
    pos: u64,
}
impl Read for Payload {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = (&mut self.file)
            .take(self.len.saturating_sub(self.pos))
            .read(buf)?;
        self.pos += n as u64;
        Ok(n)
    }
}
impl Seek for Payload {
    fn seek(&mut self, from: SeekFrom) -> io::Result<u64> {
        let pos = match from {
            SeekFrom::Start(n) => Some(n),
            SeekFrom::Current(n) => self.pos.checked_add_signed(n),
            SeekFrom::End(n) => self.len.checked_add_signed(n),
        }
        .filter(|n| *n <= self.len)
        .ok_or_else(|| invalid("Invalid ZIP offset"))?;
        self.file.seek(SeekFrom::Start(self.start + pos))?;
        self.pos = pos;
        Ok(pos)
    }
}

fn archive(mut file: File, limits: ArchiveLimits) -> io::Result<ZipArchive<BufReader<Payload>>> {
    let size = file.metadata()?.len();
    if size > limits.archive_bytes {
        return Err(invalid(&archive_too_large(&limits)));
    }
    let mut marker = [0; 4];
    file.read_exact(&mut marker)?;
    let start = if &marker == b"ACT1" { 4 } else { 0 };
    file.seek(SeekFrom::End(-4))?;
    file.read_exact(&mut marker)?;
    let end = if start == 0 && &marker == b"ACT1" {
        size - 4
    } else {
        size
    };
    let mut reader = BufReader::new(Payload {
        file,
        start,
        len: end - start,
        pos: 0,
    });
    // Bound the directory before zip allocates its index. zip collapses duplicate names.
    let mut tail = vec![0; (end - start).min(65535 + 22) as usize];
    reader.seek(SeekFrom::End(-(tail.len() as i64)))?;
    reader.read_exact(&mut tail)?;
    let record = tail
        .windows(4)
        .rposition(|w| w == b"PK\x05\x06")
        .and_then(|i| tail.get(i..))
        .filter(|r| r.len() >= 22 && r.len() == 22 + u16::from_le_bytes([r[20], r[21]]) as usize)
        .ok_or_else(|| invalid("Invalid ActOne ZIP directory"))?;
    let count = u16::from_le_bytes([record[10], record[11]]) as usize;
    limits.check_count(count).map_err(|s| invalid(&s))?;
    let directory_size = u32::from_le_bytes(record[12..16].try_into().unwrap());
    if directory_size > 16 * 1024 * 1024 {
        return Err(invalid("ZIP directory too large"));
    }
    let offset = u32::from_le_bytes(record[16..20].try_into().unwrap()) as u64;
    if offset + directory_size as u64 != end - start - record.len() as u64
        || record[4..8] != [0; 4]
        || record[8..10] != record[10..12]
    {
        return Err(invalid("Invalid or multi-volume ZIP directory"));
    }
    let zip = ZipArchive::with_config(
        Config {
            archive_offset: ArchiveOffset::Known(0),
        },
        reader,
    )?;
    if zip.len() != count
        || zip.central_directory_start() + directory_size as u64
            != end - start - record.len() as u64
    {
        return Err(invalid("Duplicate entries or inconsistent ZIP directory"));
    }
    Ok(zip)
}

fn component(s: &str) -> bool {
    let stem = s
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    !s.is_empty()
        && !s.ends_with([' ', '.'])
        && s.len() <= 255
        && !s.contains(['\\', ':', '*', '?', '"', '<', '>', '|'])
        && !s.chars().any(char::is_control)
        && !matches!(
            stem.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$" | "CLOCK$"
        )
        && !["COM", "LPT"].iter().any(|prefix| {
            stem.strip_prefix(prefix)
                .is_some_and(|n| n.chars().count() == 1 && "123456789¹²³".contains(n))
        })
}

#[derive(Default)]
struct Paths(HashMap<String, (String, bool, bool)>);
impl Paths {
    fn add(&mut self, name: &str, dir: bool) -> io::Result<()> {
        let bad = || invalid(&format!("Unsafe or conflicting entry: {name:?}"));
        if name.len() > 4096 {
            return Err(bad());
        }
        let path = name.strip_suffix('/').unwrap_or(name);
        let mut prefix = String::new();
        for (index, part) in path.split('/').enumerate() {
            if index >= 64 || !component(part) || self.0.len() >= 32768 {
                return Err(bad());
            }
            if index > 0 {
                prefix.push('/')
            }
            prefix.push_str(part);
            let leaf = prefix == path;
            let folder = !leaf || dir;
            let key = prefix.nfc().collect::<String>().to_lowercase();
            if let Some((original, is_dir, explicit)) = self.0.get_mut(&key) {
                if *original != prefix || !folder || !*is_dir || (leaf && *explicit) {
                    return Err(bad());
                }
                *explicit |= leaf;
            } else {
                self.0.insert(key, (prefix.clone(), folder, leaf));
            }
        }
        Ok(())
    }
}

#[cfg(target_os = "linux")]
fn create(root: &Path, name: &str, dir: bool) -> io::Result<Option<File>> {
    use rustix::fs::{CWD, Mode, OFlags, mkdirat, openat};
    let flags = OFlags::DIRECTORY | OFlags::NOFOLLOW | OFlags::CLOEXEC | OFlags::RDONLY;
    let mut parent = openat(CWD, root, flags, Mode::empty())?;
    let mut parts = name.trim_end_matches('/').split('/').peekable();
    while let Some(part) = parts.next() {
        if !dir && parts.peek().is_none() {
            let file = openat(
                &parent,
                part,
                OFlags::CREATE | OFlags::EXCL | OFlags::NOFOLLOW | OFlags::WRONLY | OFlags::CLOEXEC,
                Mode::from_raw_mode(0o600),
            )?;
            return Ok(Some(File::from(file)));
        }
        match mkdirat(&parent, part, Mode::from_raw_mode(0o700)) {
            Ok(()) | Err(rustix::io::Errno::EXIST) => (),
            Err(e) => return Err(e.into()),
        }
        parent = openat(&parent, part, flags, Mode::empty())?;
    }
    Ok(None)
}

#[cfg(not(target_os = "linux"))]
fn create(root: &Path, name: &str, dir: bool) -> io::Result<Option<File>> {
    let mut path = root.to_owned();
    for part in name.trim_end_matches('/').split('/') {
        path.push(part);
        if !dir && path == root.join(name) {
            return File::create_new(path).map(Some);
        }
        match fs::create_dir(&path) {
            Ok(()) => (),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {
                let meta = path.symlink_metadata()?;
                #[cfg(windows)]
                {
                    use std::os::windows::fs::MetadataExt;
                    if meta.file_attributes() & 0x400 != 0 {
                        return Err(invalid("Unsafe junction"));
                    }
                }
                if !meta.is_dir() {
                    return Err(invalid("Unsafe directory"));
                }
            }
            Err(e) => return Err(e),
        }
    }
    Ok(None)
}

fn publish(stage: &Path, dest: &Path) -> io::Result<()> {
    #[cfg(target_os = "linux")]
    {
        use rustix::fs::{CWD, RenameFlags, renameat_with};
        Ok(renameat_with(
            CWD,
            stage,
            CWD,
            dest,
            RenameFlags::NOREPLACE,
        )?)
    }
    #[cfg(windows)]
    {
        fs::rename(stage, dest)
    }
    #[cfg(not(any(windows, target_os = "linux")))]
    {
        Err(io::Error::other("Unsupported platform"))
    }
}

pub(crate) fn extract(
    file: File,
    parent: &Path,
    stem: &str,
    mut check: impl FnMut() -> io::Result<()>,
    mut progress: impl FnMut(u64, u64),
) -> io::Result<(PathBuf, usize)> {
    let limits = ArchiveLimits::default();
    if !component(stem) {
        return Err(invalid("Invalid project folder name"));
    }
    let mut zip = archive(file, limits)?;
    let mut paths = Paths::default();
    let mut total = 0;
    for i in 0..zip.len() {
        check()?;
        let entry = zip.by_index_raw(i)?;
        let dir = entry.name().ends_with('/');
        let kind = entry.unix_mode().unwrap_or_default() & 0o170000;
        if entry.encrypted()
            || (kind != 0 && kind != if dir { 0o040000 } else { 0o100000 })
            || (dir && entry.size() != 0)
            || entry.name_raw().contains(&0)
        {
            return Err(invalid(&format!("Unsupported entry: {}", entry.name())));
        }
        paths.add(entry.name(), dir)?;
        limits
            .check_entry(entry.name(), entry.size(), limits.total_bytes - total)
            .map_err(|s| invalid(&s))?;
        total += entry.size();
    }
    let mut stage_builder = tempfile::Builder::new();
    stage_builder.prefix(".actone-");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        stage_builder.permissions(fs::Permissions::from_mode(0o700));
    }
    let stage = stage_builder.tempdir_in(parent)?;
    let mut buf = [0; 65536];
    let mut bytes = 0;
    let mut count = 0;
    for i in 0..zip.len() {
        check()?;
        let mut entry = zip.by_index(i)?;
        let mut output = create(stage.path(), entry.name(), entry.is_dir())?;
        let mut size = 0;
        loop {
            check()?;
            let n = entry.read(&mut buf)?;
            if n == 0 {
                break;
            }
            size += n as u64;
            bytes += n as u64;
            if size > entry.size() || size > limits.entry_bytes || bytes > limits.total_bytes {
                return Err(invalid("Expanded size exceeds limit"));
            }
            if let Some(out) = &mut output {
                out.write_all(&buf[..n])?
            }
            progress(bytes, total);
        }
        if size != entry.size() {
            return Err(invalid("Incomplete archive entry"));
        }
        if let Some(out) = output {
            out.sync_all()?;
            count += 1
        }
    }
    for index in 1..=10000 {
        check()?;
        let dest = parent.join(if index == 1 {
            stem.to_owned()
        } else {
            format!("{stem} ({index})")
        });
        match publish(stage.path(), &dest) {
            Ok(()) => {
                let _ = stage.keep();
                return Ok((dest, count));
            }
            Err(e)
                if e.kind() == io::ErrorKind::AlreadyExists
                    || dest.try_exists().unwrap_or(false) =>
            {
                continue;
            }
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::other(
        "Choose another folder. Too many matching project names.",
    ))
}
