//! Authoritative "recent files" list on the Rust side, persisted as JSON in
//! the app data directory. Mirrors electron/recentFiles.cjs: the renderer's
//! localStorage copy is a display cache only; file access by path is granted
//! exclusively against this list, so a compromised webview cannot read files
//! the user never opened.

use crate::core::{is_markdown_path, normalize_key, FilePayload};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

pub const DEFAULT_MAX_ENTRIES: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub file_path: String,
    pub name: String,
    pub last_opened_at: i64,
}

pub struct RecentFileService {
    storage_path: Option<PathBuf>,
    entries: Vec<RecentEntry>,
    max_entries: usize,
}

impl RecentFileService {
    pub fn new(storage_path: Option<PathBuf>) -> Self {
        Self::with_max_entries(storage_path, DEFAULT_MAX_ENTRIES)
    }

    pub fn with_max_entries(storage_path: Option<PathBuf>, max_entries: usize) -> Self {
        let entries = Self::load_from_disk(&storage_path, max_entries);
        Self { storage_path, entries, max_entries }
    }

    fn load_from_disk(storage_path: &Option<PathBuf>, max_entries: usize) -> Vec<RecentEntry> {
        let Some(p) = storage_path else {
            return Vec::new();
        };
        let raw = match std::fs::read_to_string(p) {
            Ok(r) => r,
            Err(_) => return Vec::new(),
        };
        let parsed: Vec<RecentEntry> = match serde_json::from_str(&raw) {
            Ok(v) => v,
            Err(_) => return Vec::new(),
        };
        parsed
            .into_iter()
            .filter(|e| !e.file_path.is_empty() && !e.name.is_empty())
            .take(max_entries)
            .collect()
    }

    fn save_to_disk(&self) {
        let Some(p) = &self.storage_path else { return };
        if let Some(dir) = p.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        // Best-effort persistence; the in-memory list stays authoritative.
        let _ = serde_json::to_string(&self.entries)
            .map_err(|_| ())
            .and_then(|json| std::fs::write(p, json).map_err(|_| ()));
    }

    pub fn list(&self) -> Vec<RecentEntry> {
        self.entries.clone()
    }

    pub fn has_path(&self, p: &str) -> bool {
        if p.trim().is_empty() {
            return false;
        }
        let key = normalize_key(p);
        self.entries.iter().any(|e| normalize_key(&e.file_path) == key)
    }

    /// Add (or bump) a path. Returns false when the path is not markdown or
    /// does not exist. The stored path is the canonical absolute path.
    pub fn add_path(&mut self, p: &str, last_opened_at: Option<i64>) -> bool {
        if p.trim().is_empty() || !is_markdown_path(p) {
            return false;
        }
        let Some(resolved) = crate::core::resolve_path(p) else {
            return false;
        };
        if !std::fs::metadata(&resolved).map(|m| m.is_file()).unwrap_or(false) {
            return false;
        }
        let key = normalize_key(p);
        let file_path = resolved.to_string_lossy().to_string();
        let name = resolved
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("file")
            .to_string();
        let at = last_opened_at.unwrap_or_else(now_ms);
        self.entries.retain(|e| normalize_key(&e.file_path) != key);
        self.entries.insert(
            0,
            RecentEntry { file_path, name, last_opened_at: at },
        );
        self.entries.sort_by(|a, b| b.last_opened_at.cmp(&a.last_opened_at));
        if self.entries.len() > self.max_entries {
            self.entries.truncate(self.max_entries);
        }
        self.save_to_disk();
        true
    }

    pub fn remove_path(&mut self, p: &str) -> bool {
        if p.trim().is_empty() {
            return false;
        }
        let key = normalize_key(p);
        let before = self.entries.len();
        self.entries.retain(|e| normalize_key(&e.file_path) != key);
        let changed = self.entries.len() != before;
        if changed {
            self.save_to_disk();
        }
        changed
    }

    /// The read-by-path gate. Only paths already present in this list —
    /// files the user actually opened before — are readable; everything else
    /// is rejected before any I/O. A successful read bumps the entry's
    /// timestamp. `read_payload` performs the actual (size-capped) read and
    /// is injected so tests run without real files.
    pub fn open_by_path<F>(&mut self, p: &str, read_payload: F) -> Option<FilePayload>
    where
        F: FnOnce(&Path) -> Result<FilePayload, crate::core::ReadError>,
    {
        if p.trim().is_empty() || !is_markdown_path(p) || !self.has_path(p) {
            return None;
        }
        let resolved = crate::core::resolve_path(p)?;
        match read_payload(&resolved) {
            Ok(payload) => {
                self.add_path(p, Some(now_ms()));
                Some(payload)
            }
            Err(_) => None,
        }
    }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::MAX_READ_BYTES;

    fn temp_service(tag: &str) -> (RecentFileService, PathBuf) {
        let dir = std::env::temp_dir().join(format!("vela-recent-test-{}", tag));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let svc = RecentFileService::new(Some(dir.join("recent.json")));
        (svc, dir)
    }

    fn read_ok(path: &Path) -> Result<FilePayload, crate::core::ReadError> {
        crate::core::read_markdown_payload(path, MAX_READ_BYTES)
    }

    #[test]
    fn add_requires_existing_markdown_file() {
        let (mut svc, dir) = temp_service("add");
        assert!(!svc.add_path("not-an-md.docx", None));
        assert!(!svc.add_path("", None));
        assert!(!svc.add_path(dir.join("missing.md").to_str().unwrap(), None));
        let f = dir.join("a.md");
        std::fs::write(&f, "x").unwrap();
        assert!(svc.add_path(f.to_str().unwrap(), None));
        assert_eq!(svc.list().len(), 1);
        assert_eq!(svc.list()[0].name, "a.md");
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn duplicate_opens_bump_timestamp_without_duplicating() {
        let (mut svc, dir) = temp_service("dedup");
        let f = dir.join("a.md");
        std::fs::write(&f, "x").unwrap();
        assert!(svc.add_path(f.to_str().unwrap(), Some(100)));
        assert!(svc.add_path(f.to_str().unwrap(), Some(200)));
        let list = svc.list();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].last_opened_at, 200);
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn sorted_by_recency_and_capped() {
        let (mut svc, dir) = temp_service("cap");
        for i in 0..25 {
            let f = dir.join(format!("f{}.md", i));
            std::fs::write(&f, "x").unwrap();
            svc.add_path(f.to_str().unwrap(), Some(1000 + i));
        }
        let list = svc.list();
        assert_eq!(list.len(), DEFAULT_MAX_ENTRIES);
        // Newest first: f24 (1124) .. f5 (1005)
        assert!(list[0].name.contains("f24"));
        assert!(list[19].name.contains("f5"));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn remove_path_deletes_single_entry_and_persists() {
        let (mut svc, dir) = temp_service("rm");
        let a = dir.join("a.md");
        let b = dir.join("b.md");
        std::fs::write(&a, "x").unwrap();
        std::fs::write(&b, "y").unwrap();
        svc.add_path(a.to_str().unwrap(), Some(1));
        svc.add_path(b.to_str().unwrap(), Some(2));
        assert!(svc.remove_path(a.to_str().unwrap()));
        assert!(!svc.remove_path(a.to_str().unwrap()));
        assert_eq!(svc.list().len(), 1);
        // Persisted: a fresh service does not see a.md anymore.
        let svc2 = RecentFileService::new(Some(dir.join("recent.json")));
        assert_eq!(svc2.list().len(), 1);
        assert!(!svc2.has_path(a.to_str().unwrap()));
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn open_by_path_is_gated_by_membership() {
        let (mut svc, dir) = temp_service("gate");
        let f = dir.join("a.md");
        std::fs::write(&f, "content").unwrap();
        // Not in list yet: rejected before any I/O.
        assert!(svc.open_by_path(f.to_str().unwrap(), read_ok).is_none());
        // Explicitly never-opened non-listed file stays unreadable.
        let other = dir.join("secret.txt");
        std::fs::write(&other, "s").unwrap();
        assert!(svc.open_by_path(other.to_str().unwrap(), read_ok).is_none());
        // After a real open (argv/save-as) registers it, reads succeed and
        // the timestamp bumps.
        svc.add_path(f.to_str().unwrap(), Some(1));
        let payload = svc.open_by_path(f.to_str().unwrap(), read_ok).unwrap();
        assert_eq!(payload.content, "content");
        assert!(svc.list()[0].last_opened_at > 1);
        // Non-markdown listed entries are impossible via add_path, and an
        // oversized file is rejected through the injected reader's error.
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn corrupted_storage_loads_empty() {
        let dir = std::env::temp_dir().join("vela-recent-test-corrupt");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("recent.json"), "not json{").unwrap();
        let svc = RecentFileService::new(Some(dir.join("recent.json")));
        assert!(svc.list().is_empty());
        std::fs::remove_dir_all(&dir).ok();
    }
}
