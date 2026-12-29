use super::extract::*;
use std::{
    fs::{self, File},
    io::{self, Cursor, Write},
    path::Path,
};
use zip::{ZipWriter, write::SimpleFileOptions};

fn pack(items: &[(&str, &[u8])]) -> Vec<u8> {
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    for &(name, data) in items {
        if name.ends_with('/') {
            zip.add_directory(name, SimpleFileOptions::default())
                .unwrap();
        } else {
            zip.start_file(name, SimpleFileOptions::default()).unwrap();
            zip.write_all(data).unwrap();
        }
    }
    zip.finish().unwrap().into_inner()
}

fn copy(source: &Path, parent: &Path) -> io::Result<(std::path::PathBuf, usize)> {
    extract(File::open(source)?, parent, "Story", || Ok(()), |_, _| {})
}

#[test]
fn saved_entries_are_preserved_for_all_markers_and_collisions() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let source = root.join("Story.actone");
    let items: &[(&str, &[u8])] = &[
        ("scripts/α.fountain", b"INT. ROOM\r\n"),
        ("scripts/தமிழ்.md", b"# chapter"),
        ("canvas/drawing.excalidraw", b"{}"),
        ("assets/picture.bin", b"\0\xff\x86"),
        ("unknown/meta.dat", b"future"),
        ("empty/", b""),
    ];
    let zip = pack(items);
    fs::create_dir(root.join("Story")).unwrap();
    for (n, bytes) in [
        zip.clone(),
        [b"ACT1".as_slice(), &zip].concat(),
        [&zip[..], b"ACT1"].concat(),
    ]
    .into_iter()
    .enumerate()
    {
        fs::write(&source, &bytes).unwrap();
        let (out, count) = copy(&source, root).unwrap();
        assert_eq!(out, root.join(format!("Story ({})", n + 2)));
        assert_eq!(count, 5);
        for &(path, expected) in items {
            if path.ends_with('/') {
                assert!(out.join(path).is_dir())
            } else {
                assert_eq!(fs::read(out.join(path)).unwrap(), expected)
            }
        }
        assert_eq!(fs::read(&source).unwrap(), bytes);
    }
}

#[test]
fn preflight_rejects_unsafe_paths_collisions_and_links() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let path = root.join("Story.actone");
    for name in [
        "../escape",
        "/tmp/file",
        "C:archive",
        "\\\\remote\\share",
        "bad\\..\\a",
        "a/b:ads",
        "dir//part",
        "NUL.txt",
        "bad. ",
        "COM1",
        "a/./b",
        "./",
        "a/..",
        "LPT¹.doc",
    ] {
        fs::write(&path, pack(&[(name, b"")])).unwrap();
        assert!(copy(&path, root).is_err(), "{name}");
    }
    for pair in [
        ["file", "FILE"],
        ["a", "a/b"],
        ["a/b", "a"],
        ["A/b", "a/c"],
        ["é", "e\u{301}"],
    ] {
        fs::write(&path, pack(&[(pair[0], b""), (pair[1], b"")])).unwrap();
        assert!(copy(&path, root).is_err());
    }
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    zip.add_symlink("escape", "../outside", SimpleFileOptions::default())
        .unwrap();
    fs::write(&path, zip.finish().unwrap().into_inner()).unwrap();
    assert!(copy(&path, root).is_err());
    assert_eq!(root.read_dir().unwrap().count(), 1);
}

#[test]
fn corrupt_oversized_duplicate_and_forged_entries_do_not_publish() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Story.actone");
    let good = pack(&[("one", b"content"), ("two", b"other")]);
    for mode in 0..6 {
        let mut bytes = good.clone();
        let pos = bytes.windows(4).position(|s| s == b"PK\x01\x02").unwrap();
        match mode {
            0 => bytes[pos + 16] ^= 1,
            1 => bytes[pos + 24..pos + 28].copy_from_slice(&u32::MAX.to_le_bytes()),
            2 => bytes[pos + 24..pos + 28].copy_from_slice(&1u32.to_le_bytes()),
            3 => bytes.truncate(pos),
            4 => {
                let i = bytes.windows(3).rposition(|s| s == b"two").unwrap();
                bytes[i..i + 3].copy_from_slice(b"one")
            }
            _ => bytes[pos + 38..pos + 42].copy_from_slice(&(0o010644u32 << 16).to_le_bytes()),
        }
        fs::write(&path, bytes).unwrap();
        assert!(copy(&path, dir.path()).is_err(), "mode {mode}");
        assert_eq!(dir.path().read_dir().unwrap().count(), 1);
    }
}

#[test]
fn cancellation_and_destination_failure_clean_only_owned_files() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Story.actone");
    fs::write(&path, pack(&[("large", &vec![42; 300000])])).unwrap();
    assert!(copy(&path, &path).is_err());
    let bytes = std::cell::Cell::new(0);
    let result = extract(
        File::open(&path).unwrap(),
        dir.path(),
        "Story",
        || {
            if bytes.get() > 0 {
                Err(io::Error::other("Cancelled"))
            } else {
                Ok(())
            }
        },
        |n, _| bytes.set(n),
    );
    assert!(result.is_err());
    assert!(bytes.get() <= 65536);
    assert_eq!(dir.path().read_dir().unwrap().count(), 1);
}

#[test]
fn simultaneous_publication_never_replaces_output() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Story.actone");
    fs::write(&path, pack(&[("name", b"data")])).unwrap();
    std::thread::scope(|scope| {
        let a = scope.spawn(|| copy(&path, dir.path()).unwrap());
        let b = scope.spawn(|| copy(&path, dir.path()).unwrap());
        assert_ne!(a.join().unwrap().0, b.join().unwrap().0);
    });
}

#[test]
#[ignore = "manual streaming measurement and constrained filesystem test"]
fn large_stream_and_full_destination() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("Story.actone");
    let mut zip = ZipWriter::new(File::create(&path).unwrap());
    let block = [42; 65536];
    for name in ["first", "second"] {
        zip.start_file(
            name,
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated),
        )
        .unwrap();
        for _ in 0..1536 {
            zip.write_all(&block).unwrap();
        }
    }
    zip.finish().unwrap();
    let started = std::time::Instant::now();
    let (output, count) = copy(&path, dir.path()).unwrap();
    assert_eq!(count, 2);
    assert_eq!(
        fs::metadata(output.join("second")).unwrap().len(),
        96 * 1024 * 1024
    );
    eprintln!("192 MiB extracted in {:?}", started.elapsed());
    if let Some(destination) = std::env::var_os("ACTONE_LIMITED_TEST_PARENT") {
        let scratch = tempfile::tempdir_in(destination).unwrap();
        let err = copy(&path, scratch.path()).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::StorageFull);
        assert_eq!(scratch.path().read_dir().unwrap().count(), 0);
    }
}
