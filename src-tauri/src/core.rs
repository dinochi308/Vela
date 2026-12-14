//! Pure, runtime-free logic for the Tauri shell: argv parsing, markdown
//! path rules, read size limits, session write whitelist and the pending
//! file queue. Mirrors the behavior of the Electron main process
//! (electron/fileOps.cjs, electron/pendingFiles.cjs) so both shells behave
//! identically. All unit-testable without a Tauri runtime.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

/// Read size cap, aligned with electron/fileOps.cjs (10 MB).
pub const MAX_READ_BYTES: u64 = 10 * 1024 * 1024;

/// Read size cap for PDF files to be converted locally (100 MB).
pub const MAX_PDF_READ_BYTES: u64 = 100 * 1024 * 1024;

/// Extensions the app may open/write, aligned with the 6 entries of
/// electron/fileOps.cjs isMarkdownPath.
pub const MARKDOWN_EXTENSIONS: [&str; 6] = ["md", "markdown", "mdown", "mkd", "mdx", "txt"];

/// Payload sent to the renderer. Field names match the Electron
/// `DesktopFilePayload` interface (camelCase) so the frontend needs no changes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct FilePayload {
    pub file_path: String,
    pub name: String,
    pub folder: String,
    pub content: String,
    pub size_bytes: u64,
    pub last_modified_ms: i64,
}

#[derive(Debug, PartialEq)]
pub enum ReadError {
    NotFound,
    NotAFile,
    NotUtf8,
    TooLarge { size: u64, max: u64 },
    Io,
}

/// Strip surrounding double or single quotes from a CLI path argument
/// (Windows explorer passes quoted paths).
pub fn strip_path_quotes(arg: &str) -> &str {
    let s = arg.trim();
    if s.len() >= 2
        && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\'')))
    {
        &s[1..s.len() - 1]
    } else {
        s
    }
}

pub fn is_markdown_path(p: &str) -> bool {
    Path::new(strip_path_quotes(p))
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| MARKDOWN_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

pub fn is_pdf_path(p: &str) -> bool {
    Path::new(strip_path_quotes(p))
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false)
}

/// Extract candidate PDF file paths from CLI argv.
pub fn extract_pdf_args<I, F>(argv: I, exists: F) -> Vec<String>
where
    I: IntoIterator<Item = String>,
    F: Fn(&str) -> bool,
{
    let mut out: Vec<String> = Vec::new();
    for arg in argv {
        let s = strip_path_quotes(&arg).trim().to_string();
        if s.is_empty() || s.starts_with('-') || !is_pdf_path(&s) || !exists(&s) {
            continue;
        }
        let key = normalize_key(&s);
        if out.iter().any(|o| normalize_key(o) == key) {
            continue;
        }
        out.push(s);
    }
    out
}

/// Compute the next non-existing `.md` sibling path for a PDF file:
/// `name.md`, `name (1).md`, `name (2).md`, ...
pub fn next_available_markdown_path(pdf_path: &Path) -> Option<PathBuf> {
    let parent = pdf_path.parent()?;
    let stem = pdf_path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("document");
    let first = parent.join(format!("{}.md", stem));
    if !first.exists() {
        return Some(first);
    }
    for i in 1..10_000u32 {
        let candidate = parent.join(format!("{} ({}).md", stem, i));
        if !candidate.exists() {
            return Some(candidate);
        }
    }
    None
}

/// Atomically write converted Markdown next to `pdf_path` without ever
/// overwriting an existing file (`name.md`, `name (1).md`, ...).
pub fn write_markdown_no_overwrite(pdf_path: &Path, content: &str) -> Result<PathBuf, std::io::Error> {
    use std::io::Write;
    let parent = pdf_path.parent().ok_or_else(|| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "PDF path has no parent directory")
    })?;
    let stem = pdf_path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("document");

    for attempt in 0..10_000u32 {
        let name = if attempt == 0 {
            format!("{}.md", stem)
        } else {
            format!("{} ({}).md", stem, attempt)
        };
        let candidate = parent.join(name);
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&candidate)
        {
            Ok(mut file) => {
                file.write_all(content.as_bytes())?;
                return Ok(candidate);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }

    Err(std::io::Error::new(
        std::io::ErrorKind::AlreadyExists,
        "could not allocate unique .md filename",
    ))
}

/// Case-insensitive comparison key on Windows, exact elsewhere. Existing
/// paths are canonicalized first (so `C:\a.md`, `c:\A.MD` and the `\\?\`
/// canonical form all map to one key); missing paths fall back to the plain
/// trimmed form. Used for whitelist, recent-list and queue dedup comparisons.
pub fn normalize_key(p: &str) -> String {
    let s = strip_path_quotes(p).trim();
    let text = match Path::new(s).canonicalize() {
        Ok(c) => c.to_string_lossy().to_string(),
        Err(_) => s.to_string(),
    };
    if cfg!(windows) {
        text.to_ascii_lowercase()
    } else {
        text
    }
}

/// Canonical absolute path, falling back to a cleaned absolute form when the
/// file does not exist (canonicalize requires existence).
pub fn resolve_path(p: &str) -> Option<PathBuf> {
    let s = strip_path_quotes(p).trim();
    if s.is_empty() {
        return None;
    }
    let path = Path::new(s);
    match path.canonicalize() {
        Ok(c) => Some(c),
        Err(_) => {
            let abs = if path.is_absolute() {
                path.to_path_buf()
            } else {
                std::env::current_dir().ok()?.join(path)
            };
            Some(abs)
        }
    }
}

/// Renderer-facing display form of a path: strips the Windows canonical
/// `\\?\` prefix (and the UNC `\\?\UNC\` form) so the recent list and tab
/// UI show `C:\...`, while internal comparisons keep using
/// `normalize_key`, which canonicalizes again and stays consistent.
pub fn display_path(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{}", rest);
    }
    s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
}

/// Extract candidate markdown file paths from CLI argv. Flags (leading `-`)
/// are skipped, quotes stripped, extension and existence checked, and
/// duplicates removed. Mirrors `extractMarkdownArgs` in electron/main.cjs.
pub fn extract_markdown_args<I, F>(argv: I, exists: F) -> Vec<String>
where
    I: IntoIterator<Item = String>,
    F: Fn(&str) -> bool,
{
    let mut out: Vec<String> = Vec::new();
    for arg in argv {
        let s = strip_path_quotes(&arg).trim().to_string();
        if s.is_empty() || s.starts_with('-') || !is_markdown_path(&s) || !exists(&s) {
            continue;
        }
        let key = normalize_key(&s);
        if out.iter().any(|o| normalize_key(o) == key) {
            continue;
        }
        out.push(s);
    }
    out
}

/// Files the user actually opened this session and may therefore be written
/// back to. Mirrors the Electron write whitelist (registerOpenedPath).
#[derive(Default)]
pub struct SessionWhitelist {
    keys: HashSet<String>,
}

impl SessionWhitelist {
    pub fn register(&mut self, path: &str) {
        self.keys.insert(normalize_key(path));
    }

    pub fn can_write(&self, path: &str) -> bool {
        self.keys.contains(&normalize_key(path))
    }
}

/// Files waiting for the renderer handshake. Duplicate paths are queued only
/// once (argv and platform open-file events can both deliver the same file).
#[derive(Default)]
pub struct PendingQueue {
    items: Vec<FilePayload>,
}

impl PendingQueue {
    /// Returns false when a payload for the same path is already queued.
    pub fn push(&mut self, payload: FilePayload) -> bool {
        let key = normalize_key(&payload.file_path);
        if self.items.iter().any(|i| normalize_key(&i.file_path) == key) {
            return false;
        }
        self.items.push(payload);
        true
    }

    pub fn drain(&mut self) -> Vec<FilePayload> {
        std::mem::take(&mut self.items)
    }

    pub fn len(&self) -> usize {
        self.items.len()
    }

    pub fn is_empty(&self) -> bool {
        self.items.is_empty()
    }
}

/// Read a markdown file into a payload with the same rules as the Electron
/// shell: must be an existing regular file with an allowed extension, and
/// within the read size cap. Extension checking is the caller's gate for
/// renderer-initiated reads; argv paths are pre-filtered by
/// `extract_markdown_args`.
pub fn read_markdown_payload(path: &Path, max_read_bytes: u64) -> Result<FilePayload, ReadError> {
    let meta = std::fs::metadata(path).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => ReadError::NotFound,
        _ => ReadError::Io,
    })?;
    if !meta.is_file() {
        return Err(ReadError::NotAFile);
    }
    let size = meta.len();
    if size > max_read_bytes {
        return Err(ReadError::TooLarge { size, max: max_read_bytes });
    }
    let content = std::fs::read_to_string(path).map_err(|e| match e.kind() {
        std::io::ErrorKind::InvalidData => ReadError::NotUtf8,
        _ => ReadError::Io,
    })?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_string();
    let folder = path
        .parent()
        .and_then(|d| d.file_name())
        .and_then(|n| n.to_str())
        .unwrap_or("local")
        .to_string();
    let last_modified_ms = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Ok(FilePayload {
        file_path: display_path(path),
        name,
        folder,
        content,
        size_bytes: size,
        last_modified_ms,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payload(path: &str) -> FilePayload {
        FilePayload {
            file_path: path.to_string(),
            name: "f.md".to_string(),
            folder: "docs".to_string(),
            content: String::new(),
            size_bytes: 0,
            last_modified_ms: 0,
        }
    }

    #[test]
    fn strip_path_quotes_removes_matching_quotes() {
        assert_eq!(strip_path_quotes("\"C:\\a b\\n.md\""), "C:\\a b\\n.md");
        assert_eq!(strip_path_quotes("'notes/x.md'"), "notes/x.md");
        assert_eq!(strip_path_quotes("plain.md"), "plain.md");
        assert_eq!(strip_path_quotes("  spaced.md  "), "spaced.md");
        // Unbalanced quotes stay untouched.
        assert_eq!(strip_path_quotes("\"open.md"), "\"open.md");
    }

    #[test]
    fn is_markdown_path_checks_extension_case_insensitively() {
        assert!(is_markdown_path("a.md"));
        assert!(is_markdown_path("a.MARKDOWN"));
        assert!(is_markdown_path("a.Mdx"));
        assert!(is_markdown_path("a.txt"));
        assert!(is_markdown_path("a.mdown"));
        assert!(is_markdown_path("a.MKD"));
        assert!(is_markdown_path("\"quoted.MD\""));
        assert!(!is_markdown_path("a.exe"));
        assert!(!is_markdown_path("a.md.exe"));
        assert!(!is_markdown_path("noext"));
        assert!(!is_markdown_path(""));
    }

    #[test]
    fn display_path_strips_windows_canonical_prefix() {
        assert_eq!(display_path(Path::new(r"\\?\C:\docs\a.md")), r"C:\docs\a.md");
        assert_eq!(display_path(Path::new(r"\\?\UNC\server\share\a.md")), r"\\server\share\a.md");
        // Plain paths and non-Windows forms pass through unchanged.
        assert_eq!(display_path(Path::new("C:\\docs\\a.md")), "C:\\docs\\a.md");
        assert_eq!(display_path(Path::new("/home/u/a.md")), "/home/u/a.md");
    }

    #[cfg(windows)]
    #[test]
    fn normalize_key_is_case_insensitive_on_windows() {
        assert_eq!(normalize_key("C:\\A\\B.md"), normalize_key("c:\\a\\b.md"));
    }

    #[test]
    fn normalize_key_matches_canonical_form_of_existing_files() {
        let dir = std::env::temp_dir().join("vela-core-key-test");
        std::fs::create_dir_all(&dir).unwrap();
        let f = dir.join("key.md");
        std::fs::write(&f, "x").unwrap();
        let plain = f.to_str().unwrap().to_string();
        let canonical = f.canonicalize().unwrap().to_string_lossy().to_string();
        assert_eq!(normalize_key(&plain), normalize_key(&canonical));
        // Missing files still compare by their plain trimmed form.
        assert_eq!(
            normalize_key("C:\\no\\such.md"),
            normalize_key("c:\\no\\such.md")
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn extract_markdown_args_filters_flags_quotes_and_dups() {
        let exists = |p: &str| p != "C:\\missing.md";
        let args = vec![
            "\"C:\\a b\\note.md\"".to_string(),
            "--flag".to_string(),
            "C:\\a b\\NOTE.MD".to_string(), // same file, different case
            "C:\\missing.md".to_string(),
            "C:\\other.mdx".to_string(),
            "C:\\skip.exe".to_string(),
            "".to_string(),
        ];
        let out = extract_markdown_args(args, exists);
        assert_eq!(out.len(), 2);
        assert_eq!(strip_path_quotes(&out[0]), "C:\\a b\\note.md");
        assert_eq!(out[1], "C:\\other.mdx");
    }

    #[test]
    fn whitelist_is_case_insensitive_on_windows_and_defaults_closed() {
        let mut wl = SessionWhitelist::default();
        assert!(!wl.can_write("C:\\docs\\a.md"));
        wl.register("C:\\docs\\a.md");
        #[cfg(windows)]
        assert!(wl.can_write("C:\\DOCS\\A.MD"));
        #[cfg(not(windows))]
        assert!(wl.can_write("C:\\docs\\a.md"));
        assert!(!wl.can_write("C:\\docs\\b.md"));
    }

    #[test]
    fn pending_queue_dedups_by_path_and_drains() {
        let mut q = PendingQueue::default();
        assert!(q.push(payload("C:\\a.md")));
        assert!(!q.push(payload("C:\\A.md"))); // dup, case-insensitive on Windows
        assert!(q.push(payload("C:\\b.md")));
        assert_eq!(q.len(), 2);
        let drained = q.drain();
        assert_eq!(drained.len(), 2);
        assert!(q.is_empty());
        assert!(q.push(payload("C:\\a.md"))); // drained, so allowed again
    }

    #[test]
    fn read_markdown_payload_enforces_size_cap() {
        let dir = std::env::temp_dir().join("vela-core-test");
        std::fs::create_dir_all(&dir).unwrap();
        let small = dir.join("small.md");
        std::fs::write(&small, "# hello").unwrap();
        let p = read_markdown_payload(&small, MAX_READ_BYTES).unwrap();
        assert_eq!(p.name, "small.md");
        assert_eq!(p.content, "# hello");
        assert!(p.size_bytes == 7);

        let big = dir.join("big.md");
        std::fs::write(&big, vec![b'x'; 64]).unwrap();
        match read_markdown_payload(&big, 32) {
            Err(ReadError::TooLarge { size, max }) => {
                assert_eq!(size, 64);
                assert_eq!(max, 32);
            }
            other => panic!("expected TooLarge, got {:?}", other),
        }

        let missing = dir.join("nope.md");
        assert_eq!(read_markdown_payload(&missing, 32), Err(ReadError::NotFound));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn read_markdown_payload_rejects_directory_and_bad_utf8() {
        let dir = std::env::temp_dir().join("vela-core-test2");
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(
            read_markdown_payload(&dir, MAX_READ_BYTES),
            Err(ReadError::NotAFile)
        );
        let bin = dir.join("bin.md");
        std::fs::write(&bin, [0xFF, 0xFE, 0x00]).unwrap();
        assert_eq!(
            read_markdown_payload(&bin, MAX_READ_BYTES),
            Err(ReadError::NotUtf8)
        );
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn payload_serializes_camel_case() {
        let p = payload("C:\\docs\\a.md");
        let json = serde_json::to_string(&p).unwrap();
        assert!(json.contains("\"filePath\":\"C:\\\\docs\\\\a.md\""));
        assert!(json.contains("\"sizeBytes\""));
        assert!(json.contains("\"lastModifiedMs\""));
    }

    #[test]
    fn is_pdf_path_and_extract_pdf_args_work() {
        assert!(is_pdf_path("report.pdf"));
        assert!(is_pdf_path("\"C:\\docs\\ANNUAL.PDF\""));
        assert!(!is_pdf_path("report.md"));
        assert!(!is_pdf_path("report.pdf.exe"));

        let exists = |p: &str| p != "C:\\missing.pdf";
        let args = vec![
            "\"C:\\docs\\a.pdf\"".to_string(),
            "C:\\docs\\A.PDF".to_string(),
            "C:\\missing.pdf".to_string(),
            "C:\\docs\\note.md".to_string(),
            "--flag".to_string(),
        ];
        let out = extract_pdf_args(args, exists);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0], "C:\\docs\\a.pdf");
    }

    #[test]
    fn write_markdown_no_overwrite_auto_numbers_without_overwriting() {
        let dir = std::env::temp_dir().join("vela-pdf-no-overwrite-test");
        std::fs::remove_dir_all(&dir).ok();
        std::fs::create_dir_all(&dir).unwrap();
        let pdf = dir.join("spec.pdf");
        std::fs::write(&pdf, b"%PDF-1.4").unwrap();

        let p0 = write_markdown_no_overwrite(&pdf, "# First").unwrap();
        assert_eq!(p0.file_name().unwrap(), "spec.md");
        let p1 = write_markdown_no_overwrite(&pdf, "# Second").unwrap();
        assert_eq!(p1.file_name().unwrap(), "spec (1).md");
        let p2 = write_markdown_no_overwrite(&pdf, "# Third").unwrap();
        assert_eq!(p2.file_name().unwrap(), "spec (2).md");

        assert_eq!(std::fs::read_to_string(&p0).unwrap(), "# First");
        assert_eq!(std::fs::read_to_string(&p1).unwrap(), "# Second");
        assert_eq!(std::fs::read_to_string(&p2).unwrap(), "# Third");

        let next = next_available_markdown_path(&pdf).unwrap();
        assert_eq!(next.file_name().unwrap(), "spec (3).md");

        std::fs::remove_dir_all(&dir).ok();
    }
}
