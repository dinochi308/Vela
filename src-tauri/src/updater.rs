//! In-app self-updater for Vela (no NSIS/MSI installer wizard).
//!
//! Responsibilities:
//! - Check update manifest from GitHub Releases or `VELA_UPDATE_ENDPOINT` override.
//! - Validate URLs (https:// required remotely; http:// allowed only on loopback).
//! - Stream-download update artifact (.exe or .zip) with progress callbacks.
//! - Verify SHA-256 checksum before touching the installed executable.
//! - Persist & recover untitled tab drafts across update restarts.
//! - Spawn a hidden Windows PowerShell replacement script that waits for the
//!   current PID to exit, backs up the existing exe, replaces it atomically
//!   (rolling back on failure), and relaunches the new Vela executable.

use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::time::{Duration, Instant};
use url::Url;

pub const DEFAULT_UPDATE_ENDPOINT: &str =
    "https://github.com/dinochi308/Vela/releases/latest/download/update-manifest.json";
pub const UPDATE_ENDPOINT_ENV: &str = "VELA_UPDATE_ENDPOINT";
pub const UPDATE_PUBLIC_KEY_ENV: &str = "VELA_UPDATE_PUBLIC_KEY";
pub const MANIFEST_SIGNING_DOMAIN: &str = "vela-update-manifest-v1";
/// Compile-time embedded Ed25519 public key (64 hex chars / 32 bytes).
/// Official release builds inject the release public key via `VELA_UPDATE_PUBLIC_KEY`
/// at compile time (never commit the private key to the repository).
pub const EMBEDDED_UPDATE_PUBLIC_KEY_HEX: &str = match option_env!("VELA_UPDATE_PUBLIC_KEY") {
    Some(k) => k,
    None => "REPLACE_WITH_64_HEX_ED25519_PUBLIC_KEY",
};
pub const UPDATES_SUBDIR: &str = "updates";
pub const RECOVERY_DRAFTS_FILE: &str = "recovery-drafts.json";
pub const MAX_MANIFEST_BYTES: usize = 1024 * 1024; // 1 MB
pub const MAX_ARTIFACT_BYTES: u64 = 256 * 1024 * 1024; // 256 MB
pub const MAX_EXTRACTED_EXE_BYTES: u64 = MAX_ARTIFACT_BYTES; // 256 MiB zip-bomb cap

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateManifest {
    pub version: String,
    #[serde(default)]
    pub notes: String,
    pub url: String,
    pub sha256: String,
    #[serde(default, alias = "publishedAt", alias = "published_at")]
    pub pub_date: Option<String>,
    #[serde(default)]
    pub signature: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgressState {
    pub stage: String,
    pub current_version: String,
    pub target_version: String,
    pub progress: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub downloaded_bytes: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total_bytes: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_code: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecoveryDraft {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
    pub content: String,
    #[serde(default)]
    pub last_modified: String,
    #[serde(default = "default_true")]
    pub is_dirty: bool,
}

fn default_true() -> bool {
    true
}

/// Resolve the update manifest URL from explicit override, environment variable,
/// or default GitHub Releases endpoint, enforcing URL security rules.
pub fn resolve_endpoint(override_opt: Option<&str>) -> Result<Url, String> {
    let raw = override_opt
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            std::env::var(UPDATE_ENDPOINT_ENV)
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| DEFAULT_UPDATE_ENDPOINT.to_string());

    validate_update_url(&raw, true)
}

/// Validate that a URL uses https://, or http:// strictly on loopback
/// (127.0.0.1 / localhost) when `allow_loopback_http` is true.
/// Rejects embedded credentials and all other schemes (file:, ftp:, javascript:, ...).
pub fn validate_update_url(raw: &str, allow_loopback_http: bool) -> Result<Url, String> {
    let parsed = Url::parse(raw.trim()).map_err(|e| format!("invalid update URL: {}", e))?;
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("update URL rejected: embedded credentials are not allowed".to_string());
    }
    match parsed.scheme() {
        "https" => {
            if parsed.host_str().is_none() {
                return Err("update URL rejected: missing host".to_string());
            }
            Ok(parsed)
        }
        "http" if allow_loopback_http => {
            let host = parsed.host_str().unwrap_or("");
            if host == "127.0.0.1" || host.eq_ignore_ascii_case("localhost") {
                Ok(parsed)
            } else {
                Err("update URL rejected: http:// is only allowed for localhost/127.0.0.1".to_string())
            }
        }
        scheme => Err(format!(
            "update URL rejected: unsupported scheme '{}'",
            scheme
        )),
    }
}

/// Validate the artifact download URL from the manifest.
/// Prevents HTTPS -> HTTP downgrade when the manifest itself was fetched over HTTPS.
pub fn validate_download_url(manifest_url: &Url, download_raw: &str) -> Result<Url, String> {
    let allow_loopback_http = manifest_url.scheme() == "http";
    validate_update_url(download_raw, allow_loopback_http)
}

/// Validate a 64-character hexadecimal SHA-256 string and return lowercase.
pub fn validate_sha256_hex(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.len() != 64 || !trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("invalid manifest: sha256 must be a 64-character hex string".to_string());
    }
    Ok(trimmed.to_ascii_lowercase())
}

/// Build the deterministic canonical signing payload for an `UpdateManifest`.
/// Binds `version`, `url`, `sha256`, `pubDate` (`published_at`), and `notes`
/// with a fixed domain prefix and JSON-escaped values so tampering with any
/// update field invalidates the Ed25519 signature.
pub fn canonical_manifest_payload(manifest: &UpdateManifest) -> String {
    let sha256 = manifest.sha256.trim().to_ascii_lowercase();
    let pub_date = manifest.pub_date.as_deref().unwrap_or("").trim();
    format!(
        "{}\nversion={}\nurl={}\nsha256={}\npubDate={}\nnotes={}",
        MANIFEST_SIGNING_DOMAIN,
        serde_json::to_string(manifest.version.trim()).unwrap_or_default(),
        serde_json::to_string(manifest.url.trim()).unwrap_or_default(),
        serde_json::to_string(&sha256).unwrap_or_default(),
        serde_json::to_string(pub_date).unwrap_or_default(),
        serde_json::to_string(&manifest.notes).unwrap_or_default(),
    )
}

/// Parse a 64-character hex-encoded Ed25519 public key (32 bytes).
pub fn parse_ed25519_public_key_hex(raw: &str) -> Result<VerifyingKey, String> {
    let trimmed = raw.trim();
    let bytes = hex::decode(trimmed)
        .map_err(|_| "manifest signature error: invalid Ed25519 public key hex".to_string())?;
    let key_bytes: [u8; 32] = bytes.try_into().map_err(|_| {
        "manifest signature error: Ed25519 public key must be 32 bytes (64 hex chars)".to_string()
    })?;
    VerifyingKey::from_bytes(&key_bytes)
        .map_err(|e| format!("manifest signature error: invalid Ed25519 public key: {}", e))
}

/// Resolve the Ed25519 verifying key from an explicit test override, the
/// `VELA_UPDATE_PUBLIC_KEY` environment variable, or the compile-time embedded key.
pub fn resolve_update_public_key(override_opt: Option<&str>) -> Result<VerifyingKey, String> {
    let raw = override_opt
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .or_else(|| {
            std::env::var(UPDATE_PUBLIC_KEY_ENV)
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
        })
        .unwrap_or_else(|| EMBEDDED_UPDATE_PUBLIC_KEY_HEX.to_string());

    parse_ed25519_public_key_hex(&raw)
}

/// Verify the Ed25519 signature attached to `manifest` against the canonical payload.
/// Rejects missing signatures, malformed hex/lengths, invalid keys, and tampered fields.
pub fn verify_manifest_signature(
    manifest: &UpdateManifest,
    public_key_override: Option<&str>,
) -> Result<(), String> {
    let verifying_key = resolve_update_public_key(public_key_override)?;
    let sig_hex = manifest
        .signature
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "manifest signature error: signature is missing".to_string())?;

    let sig_bytes = hex::decode(sig_hex)
        .map_err(|_| "manifest signature error: signature is not valid hex".to_string())?;
    let sig_arr: [u8; 64] = sig_bytes.try_into().map_err(|_| {
        "manifest signature error: Ed25519 signature must be 64 bytes (128 hex chars)".to_string()
    })?;
    let signature = Signature::from_bytes(&sig_arr);
    let payload = canonical_manifest_payload(manifest);

    verifying_key
        .verify_strict(payload.as_bytes(), &signature)
        .map_err(|_| "manifest signature verification failed: untrusted or tampered manifest".to_string())
}

/// Sanitize a version string for safe use in a staging filename (no path traversal).
pub fn sanitize_version_for_filename(version: &str) -> Result<String, String> {
    let trimmed = version.trim().trim_start_matches('v');
    if trimmed.is_empty() || trimmed.len() > 64 || trimmed.contains("..") {
        return Err("invalid manifest: unsafe version string".to_string());
    }
    if !trimmed
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
    {
        return Err("invalid manifest: version contains disallowed characters".to_string());
    }
    Ok(trimmed.to_string())
}

/// Compare two semver-like strings (`major.minor.patch[-pre]`).
/// Pre-release versions sort lower than their plain release counterpart.
pub fn compare_semver(a: &str, b: &str) -> Ordering {
    let parse = |raw: &str| -> (Vec<u64>, Option<String>) {
        let stripped = raw.trim().trim_start_matches(['v', 'V']);
        let (core, pre) = match stripped.split_once('-') {
            Some((c, p)) => (c, Some(p.to_string())),
            None => (stripped, None),
        };
        let nums = core
            .split('.')
            .map(|part| part.parse::<u64>().unwrap_or(0))
            .collect::<Vec<_>>();
        (nums, pre)
    };

    let (nums_a, pre_a) = parse(a);
    let (nums_b, pre_b) = parse(b);
    let len = nums_a.len().max(nums_b.len()).max(3);
    for i in 0..len {
        let va = *nums_a.get(i).unwrap_or(&0);
        let vb = *nums_b.get(i).unwrap_or(&0);
        match va.cmp(&vb) {
            Ordering::Equal => continue,
            ord => return ord,
        }
    }

    match (pre_a, pre_b) {
        (None, None) => Ordering::Equal,
        (None, Some(_)) => Ordering::Greater,
        (Some(_), None) => Ordering::Less,
        (Some(pa), Some(pb)) => pa.cmp(&pb),
    }
}

pub fn is_newer_version(current: &str, candidate: &str) -> bool {
    compare_semver(candidate, current) == Ordering::Greater
}

fn ensure_tls_provider() {
    let _ = rustls::crypto::ring::default_provider().install_default();
}

/// Fetch and validate the update manifest without downloading the binary.
/// Returns `Ok(Some(manifest))` only when signature verification succeeds and
/// `manifest.version` is newer than `current_version`.
pub async fn check_for_update(
    current_version: &str,
    endpoint_override: Option<&str>,
) -> Result<Option<UpdateManifest>, String> {
    check_for_update_with_key(current_version, endpoint_override, None).await
}

/// Same as `check_for_update`, with an optional explicit Ed25519 public key hex override
/// for unit tests and local simulation.
pub async fn check_for_update_with_key(
    current_version: &str,
    endpoint_override: Option<&str>,
    public_key_override: Option<&str>,
) -> Result<Option<UpdateManifest>, String> {
    ensure_tls_provider();
    let endpoint_url = resolve_endpoint(endpoint_override)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent(format!("Vela/{}", current_version))
        .build()
        .map_err(|e| format!("network client init failed: {}", e))?;

    let resp = client
        .get(endpoint_url.clone())
        .send()
        .await
        .map_err(|e| format!("network error while checking updates: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "update server returned HTTP {}",
            resp.status().as_u16()
        ));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("network error reading update manifest: {}", e))?;
    if bytes.len() > MAX_MANIFEST_BYTES {
        return Err("invalid manifest: response exceeds 1 MB limit".to_string());
    }

    let manifest: UpdateManifest = serde_json::from_slice(&bytes)
        .map_err(|e| format!("invalid manifest JSON: {}", e))?;

    sanitize_version_for_filename(&manifest.version)?;
    validate_download_url(&endpoint_url, &manifest.url)?;
    validate_sha256_hex(&manifest.sha256)?;
    verify_manifest_signature(&manifest, public_key_override)?;

    if is_newer_version(current_version, &manifest.version) {
        Ok(Some(manifest))
    } else {
        Ok(None)
    }
}

/// Compute lowercase hex SHA-256 of a file on disk.
pub fn compute_file_sha256(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|e| format!("failed to open file for checksum: {}", e))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("failed to read file for checksum: {}", e))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Extract the first safe `.exe` binary from a `.zip` archive into `dest_exe_path`,
/// rejecting zip-slip path traversal entries and enforcing a maximum extracted size
/// (`MAX_EXTRACTED_EXE_BYTES`, 256 MiB) to defend against zip bombs.
pub fn extract_exe_from_zip(zip_path: &Path, dest_exe_path: &Path) -> Result<(), String> {
    extract_exe_from_zip_with_limit(zip_path, dest_exe_path, MAX_EXTRACTED_EXE_BYTES)
}

/// Same as `extract_exe_from_zip`, with a configurable maximum uncompressed byte limit.
pub fn extract_exe_from_zip_with_limit(
    zip_path: &Path,
    dest_exe_path: &Path,
    max_bytes: u64,
) -> Result<(), String> {
    let file = File::open(zip_path).map_err(|e| format!("failed to open update zip: {}", e))?;
    let mut archive =
        zip::ZipArchive::new(file).map_err(|e| format!("invalid update zip archive: {}", e))?;

    let mut found_index: Option<usize> = None;
    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| format!("failed reading zip entry: {}", e))?;
        let name = entry
            .name()
            .map_err(|e| format!("invalid zip entry name: {}", e))?
            .to_string();
        // Reject zip-slip traversal or absolute paths
        let rel = Path::new(&name);
        if rel.is_absolute()
            || rel.components().any(|c| {
                matches!(c, Component::ParentDir | Component::Prefix(_) | Component::RootDir)
            })
        {
            return Err(format!("unsafe zip entry path rejected: {}", name));
        }
        if !entry.is_dir() && name.to_ascii_lowercase().ends_with(".exe") {
            found_index = Some(i);
            break;
        }
    }

    let idx = found_index.ok_or_else(|| "update zip contains no .exe executable".to_string())?;
    let mut entry = archive
        .by_index(idx)
        .map_err(|e| format!("failed extracting zip entry: {}", e))?;
    if entry.size() > max_bytes {
        return Err(format!(
            "extracted executable exceeds maximum allowed size ({} bytes)",
            max_bytes
        ));
    }

    let mut out =
        File::create(dest_exe_path).map_err(|e| format!("failed creating staged exe: {}", e))?;
    let mut buf = [0u8; 64 * 1024];
    let mut written: u64 = 0;
    loop {
        let n = entry.read(&mut buf).map_err(|e| {
            let _ = fs::remove_file(dest_exe_path);
            format!("failed reading extracted exe: {}", e)
        })?;
        if n == 0 {
            break;
        }
        written = written.saturating_add(n as u64);
        if written > max_bytes {
            drop(out);
            let _ = fs::remove_file(dest_exe_path);
            return Err(format!(
                "extracted executable exceeds maximum allowed size ({} bytes)",
                max_bytes
            ));
        }
        out.write_all(&buf[..n]).map_err(|e| {
            let _ = fs::remove_file(dest_exe_path);
            format!("failed writing extracted exe: {}", e)
        })?;
    }
    out.flush()
        .map_err(|e| format!("failed flushing extracted exe: {}", e))?;
    Ok(())
}

fn is_download_canceled(cancel_flag: Option<&AtomicBool>) -> bool {
    cancel_flag.is_some_and(|flag| flag.load(AtomicOrdering::SeqCst))
}

/// Stream-download the update artifact, verify manifest signature and SHA-256,
/// and stage the final `.exe` inside `updates_dir`.
pub async fn download_and_stage_update<F>(
    manifest: &UpdateManifest,
    current_version: &str,
    endpoint_override: Option<&str>,
    updates_dir: &Path,
    on_progress: F,
) -> Result<PathBuf, String>
where
    F: FnMut(u64, Option<u64>),
{
    download_and_stage_update_with_options(
        manifest,
        current_version,
        endpoint_override,
        None,
        updates_dir,
        None,
        on_progress,
    )
    .await
}

/// Cancellable variant of `download_and_stage_update` with optional public key override.
/// When `cancel_flag` is set to `true`, aborts streaming immediately and deletes all
/// partial staging files.
pub async fn download_and_stage_update_with_options<F>(
    manifest: &UpdateManifest,
    current_version: &str,
    endpoint_override: Option<&str>,
    public_key_override: Option<&str>,
    updates_dir: &Path,
    cancel_flag: Option<&AtomicBool>,
    mut on_progress: F,
) -> Result<PathBuf, String>
where
    F: FnMut(u64, Option<u64>),
{
    if is_download_canceled(cancel_flag) {
        return Err("update download canceled".to_string());
    }

    let endpoint_url = resolve_endpoint(endpoint_override)?;
    ensure_tls_provider();
    let download_url = validate_download_url(&endpoint_url, &manifest.url)?;
    let expected_sha = validate_sha256_hex(&manifest.sha256)?;
    let safe_version = sanitize_version_for_filename(&manifest.version)?;
    verify_manifest_signature(manifest, public_key_override)?;

    fs::create_dir_all(updates_dir)
        .map_err(|e| format!("failed to create updates directory: {}", e))?;

    let is_zip = download_url
        .path()
        .to_ascii_lowercase()
        .ends_with(".zip");
    let raw_download_path = updates_dir.join(format!(
        "download-{}.{}",
        safe_version,
        if is_zip { "zip" } else { "exe" }
    ));
    let final_exe_path = updates_dir.join(format!("staged-{}.exe", safe_version));

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(300))
        .user_agent(format!("Vela/{}", current_version))
        .build()
        .map_err(|e| format!("network client init failed: {}", e))?;

    let mut resp = client
        .get(download_url)
        .send()
        .await
        .map_err(|e| format!("network error downloading update: {}", e))?;

    if is_download_canceled(cancel_flag) {
        let _ = fs::remove_file(&raw_download_path);
        return Err("update download canceled".to_string());
    }

    if !resp.status().is_success() {
        return Err(format!(
            "download failed with HTTP {}",
            resp.status().as_u16()
        ));
    }

    let total_bytes = resp.content_length();
    if let Some(total) = total_bytes {
        if total > MAX_ARTIFACT_BYTES {
            return Err("update artifact exceeds maximum allowed size".to_string());
        }
    }

    let mut file = File::create(&raw_download_path)
        .map_err(|e| format!("failed to create staging file: {}", e))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| {
            let _ = fs::remove_file(&raw_download_path);
            format!("network error during download: {}", e)
        })?
    {
        if is_download_canceled(cancel_flag) {
            drop(file);
            let _ = fs::remove_file(&raw_download_path);
            let _ = fs::remove_file(&final_exe_path);
            return Err("update download canceled".to_string());
        }
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > MAX_ARTIFACT_BYTES {
            drop(file);
            let _ = fs::remove_file(&raw_download_path);
            return Err("update artifact exceeds maximum allowed size".to_string());
        }
        file.write_all(&chunk).map_err(|e| {
            let _ = fs::remove_file(&raw_download_path);
            format!("failed writing staging file: {}", e)
        })?;
        hasher.update(&chunk);
        on_progress(downloaded, total_bytes);
        if is_download_canceled(cancel_flag) {
            drop(file);
            let _ = fs::remove_file(&raw_download_path);
            let _ = fs::remove_file(&final_exe_path);
            return Err("update download canceled".to_string());
        }
    }

    file.flush()
        .map_err(|e| format!("failed flushing staging file: {}", e))?;
    drop(file);

    if is_download_canceled(cancel_flag) {
        let _ = fs::remove_file(&raw_download_path);
        let _ = fs::remove_file(&final_exe_path);
        return Err("update download canceled".to_string());
    }

    let actual_sha = hex::encode(hasher.finalize());
    if actual_sha != expected_sha {
        let _ = fs::remove_file(&raw_download_path);
        return Err(format!(
            "SHA-256 checksum mismatch (expected {}, got {})",
            expected_sha, actual_sha
        ));
    }

    if is_zip {
        extract_exe_from_zip(&raw_download_path, &final_exe_path)?;
        let _ = fs::remove_file(&raw_download_path);
        Ok(final_exe_path)
    } else {
        // Rename verified download to final staged exe path
        if raw_download_path != final_exe_path {
            let _ = fs::remove_file(&final_exe_path);
            fs::rename(&raw_download_path, &final_exe_path)
                .map_err(|e| format!("failed finalizing staged exe: {}", e))?;
        }
        Ok(final_exe_path)
    }
}

/// Ensure `candidate` resolves inside `allowed_dir` (blocks path traversal).
pub fn ensure_path_within_dir(allowed_dir: &Path, candidate: &Path) -> Result<PathBuf, String> {
    let canon_dir = fs::canonicalize(allowed_dir)
        .map_err(|e| format!("updates directory invalid: {}", e))?;
    let canon_cand = fs::canonicalize(candidate)
        .map_err(|e| format!("staged update file not found: {}", e))?;
    if !canon_cand.starts_with(&canon_dir) {
        return Err("apply rejected: staged path escapes updates directory".to_string());
    }
    if !canon_cand.is_file() {
        return Err("apply rejected: staged path is not a file".to_string());
    }
    Ok(canon_cand)
}

/// Re-verify staged executable location and SHA-256 immediately before applying,
/// preventing TOCTOU replacement between download staging and binary swap.
pub fn verify_staged_exe_before_apply(
    updates_dir: &Path,
    staged_exe: &Path,
    expected_sha256: &str,
) -> Result<PathBuf, String> {
    let canon = ensure_path_within_dir(updates_dir, staged_exe)?;
    let expected = validate_sha256_hex(expected_sha256)?;
    let actual = compute_file_sha256(&canon)?;
    if actual != expected {
        return Err(format!(
            "SHA-256 checksum mismatch before apply (expected {}, got {})",
            expected, actual
        ));
    }
    Ok(canon)
}

/// Atomically persist untitled tab recovery drafts inside `updates_dir`.
pub fn save_recovery_drafts(updates_dir: &Path, drafts: &[RecoveryDraft]) -> Result<(), String> {
    fs::create_dir_all(updates_dir)
        .map_err(|e| format!("failed to create updates directory: {}", e))?;
    let target = updates_dir.join(RECOVERY_DRAFTS_FILE);
    if drafts.is_empty() {
        if target.exists() {
            fs::remove_file(&target)
                .map_err(|e| format!("failed to clear recovery drafts: {}", e))?;
        }
        return Ok(());
    }
    let tmp = updates_dir.join(format!("{}.tmp", RECOVERY_DRAFTS_FILE));
    let json = serde_json::to_string_pretty(drafts)
        .map_err(|e| format!("failed to serialize recovery drafts: {}", e))?;
    fs::write(&tmp, json).map_err(|e| format!("failed to write recovery drafts: {}", e))?;
    fs::rename(&tmp, &target).map_err(|e| format!("failed to finalize recovery drafts: {}", e))?;
    Ok(())
}

/// Load any untitled tab recovery drafts persisted before an update restart.
pub fn load_recovery_drafts(updates_dir: &Path) -> Vec<RecoveryDraft> {
    let target = updates_dir.join(RECOVERY_DRAFTS_FILE);
    let Ok(raw) = fs::read_to_string(&target) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<RecoveryDraft>>(&raw).unwrap_or_default()
}

/// Clear persisted recovery drafts after startup restoration.
pub fn clear_recovery_drafts(updates_dir: &Path) {
    let target = updates_dir.join(RECOVERY_DRAFTS_FILE);
    let _ = fs::remove_file(target);
}

fn escape_ps_single_quoted(path: &Path) -> String {
    let s = path.to_string_lossy();
    // Strip Windows extended-length prefix if present (\\?\) so PowerShell handles it cleanly
    let clean = s.strip_prefix(r"\\?\").unwrap_or(&s);
    clean.replace('\'', "''")
}

/// Build the detached Windows PowerShell replacement script.
/// - Waits for `wait_pid` to exit (up to 30s).
/// - Backs up `target_exe` to `target_exe.bak`.
/// - Replaces `target_exe` with `staged_exe` (with retry loop).
/// - On failure, rolls back `target_exe.bak` -> `target_exe` so the app is never broken.
/// - On success, relaunches `target_exe` (when `relaunch` is true) and cleans up temporary files.
pub fn build_windows_apply_script(
    wait_pid: u32,
    target_exe: &Path,
    staged_exe: &Path,
    relaunch: bool,
) -> String {
    build_windows_apply_script_with_retries(wait_pid, target_exe, staged_exe, relaunch, 25, 200)
}

/// Configurable retry count/delay variant of `build_windows_apply_script` (used by tests).
pub fn build_windows_apply_script_with_retries(
    wait_pid: u32,
    target_exe: &Path,
    staged_exe: &Path,
    relaunch: bool,
    max_attempts: u32,
    retry_delay_ms: u64,
) -> String {
    let target = escape_ps_single_quoted(target_exe);
    let staged = escape_ps_single_quoted(staged_exe);
    let backup = format!("{}.bak", target);
    let relaunch_block = if relaunch {
        "Start-Process -FilePath $targetExe"
    } else {
        "# relaunch disabled (test mode)"
    };

    format!(
        r#"$ErrorActionPreference = 'Stop'
$oldPid = {wait_pid}
$targetExe = '{target}'
$stagedExe = '{staged}'
$backupExe = '{backup}'

# Wait up to 30 seconds for the current Vela process to exit cleanly
for ($i = 0; $i -lt 150; $i++) {{
    if (-not (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) {{
        break
    }}
    Start-Sleep -Milliseconds 200
}}

if (-not (Test-Path -LiteralPath $stagedExe)) {{
    exit 2
}}

$backedUp = $false
try {{
    # Backup existing executable before replacing
    if (Test-Path -LiteralPath $targetExe) {{
        Copy-Item -LiteralPath $targetExe -Destination $backupExe -Force
        $backedUp = $true
    }}

    # Replace executable with retry loop (handles transient AV/OS locks)
    $replaced = $false
    for ($attempt = 0; $attempt -lt {max_attempts}; $attempt++) {{
        try {{
            Copy-Item -LiteralPath $stagedExe -Destination $targetExe -Force
            $replaced = $true
            break
        }} catch {{
            Start-Sleep -Milliseconds {retry_delay_ms}
        }}
    }}

    if (-not $replaced) {{
        throw 'Failed to replace executable after retries'
    }}

    Remove-Item -LiteralPath $stagedExe -Force -ErrorAction SilentlyContinue
    {relaunch_block}
    Remove-Item -LiteralPath $backupExe -Force -ErrorAction SilentlyContinue
}} catch {{
    # Rollback to backup so existing installation remains intact
    if ($backedUp -and (Test-Path -LiteralPath $backupExe)) {{
        Copy-Item -LiteralPath $backupExe -Destination $targetExe -Force -ErrorAction SilentlyContinue
    }}
    exit 1
}} finally {{
    Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue
}}
"#,
        wait_pid = wait_pid,
        target = target,
        staged = staged,
        backup = backup,
        relaunch_block = relaunch_block,
        max_attempts = max_attempts.max(1),
        retry_delay_ms = retry_delay_ms.max(10),
    )
}

/// Pre-flight check that the target installation directory is writable before
/// spawning the replacement helper and exiting the main app.
pub fn verify_target_dir_writable(target_exe: &Path) -> Result<(), String> {
    let dir = target_exe
        .parent()
        .ok_or_else(|| "apply failed: target executable has no parent directory".to_string())?;
    let probe = dir.join(format!(".vela-update-probe-{}.tmp", std::process::id()));
    File::create(&probe)
        .and_then(|mut f| f.write_all(b"ok"))
        .map_err(|e| format!("apply failed: installation directory is not writable ({})", e))?;
    let _ = fs::remove_file(&probe);
    Ok(())
}

/// Observe a freshly spawned apply helper for `grace` to detect immediate startup
/// or script failures (non-zero exit code) before the main application exits.
pub fn verify_apply_helper_started(
    child: &mut std::process::Child,
    grace: Duration,
) -> Result<(), String> {
    let deadline = Instant::now() + grace;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                if status.success() {
                    return Ok(());
                }
                let mut stderr_buf = String::new();
                if let Some(mut stderr) = child.stderr.take() {
                    let _ = stderr.read_to_string(&mut stderr_buf);
                }
                let detail = stderr_buf.trim();
                let code = status
                    .code()
                    .map(|c| c.to_string())
                    .unwrap_or_else(|| "unknown".to_string());
                if detail.is_empty() {
                    return Err(format!("apply script failed with exit code {}", code));
                } else {
                    return Err(format!(
                        "apply script failed with exit code {}: {}",
                        code, detail
                    ));
                }
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(40));
            }
            Err(e) => {
                return Err(format!("failed checking update apply helper status: {}", e));
            }
        }
    }
}

/// Spawn the hidden Windows PowerShell helper script to replace `target_exe` with `staged_exe`
/// after the current process exits, then relaunch `target_exe`.
/// Verifies target directory writability and checks that the helper does not immediately fail
/// before returning `Ok(())` so the caller never exits(0) on a failed helper.
#[cfg(windows)]
pub fn spawn_apply_and_relaunch(
    updates_dir: &Path,
    target_exe: &Path,
    staged_exe: &Path,
    relaunch: bool,
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::process::Stdio;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    verify_target_dir_writable(target_exe)?;

    fs::create_dir_all(updates_dir)
        .map_err(|e| format!("failed to create updates directory: {}", e))?;
    let script_path = updates_dir.join(format!("apply-update-{}.ps1", std::process::id()));
    let script_body = build_windows_apply_script(
        std::process::id(),
        target_exe,
        staged_exe,
        relaunch,
    );
    fs::write(&script_path, script_body)
        .map_err(|e| format!("failed to write apply script: {}", e))?;

    let mut child = std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
        ])
        .arg(&script_path)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("failed to spawn update apply helper: {}", e))?;

    verify_apply_helper_started(&mut child, Duration::from_millis(350))
}

#[cfg(not(windows))]
pub fn spawn_apply_and_relaunch(
    _updates_dir: &Path,
    target_exe: &Path,
    staged_exe: &Path,
    relaunch: bool,
) -> Result<(), String> {
    let backup = target_exe.with_extension("bak");
    if target_exe.exists() {
        fs::copy(target_exe, &backup)
            .map_err(|e| format!("failed to create backup: {}", e))?;
    }
    if let Err(e) = fs::copy(staged_exe, target_exe) {
        if backup.exists() {
            let _ = fs::copy(&backup, target_exe);
        }
        return Err(format!("failed to replace executable: {}", e));
    }
    let _ = fs::remove_file(staged_exe);
    let _ = fs::remove_file(&backup);
    if relaunch {
        let _ = std::process::Command::new(target_exe).spawn();
    }
    Ok(())
}

/// Best-effort cleanup of any leftover `.bak` file next to the current executable on startup.
pub fn cleanup_stale_backup(current_exe: &Path) {
    let mut bak = current_exe.as_os_str().to_os_string();
    bak.push(".bak");
    let bak_path = PathBuf::from(bak);
    if bak_path.exists() {
        let _ = fs::remove_file(bak_path);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_keypair(seed_byte: u8) -> (SigningKey, String) {
        let signing = SigningKey::from_bytes(&[seed_byte; 32]);
        let pub_hex = hex::encode(signing.verifying_key().to_bytes());
        (signing, pub_hex)
    }

    fn sign_manifest(manifest: &mut UpdateManifest, signing: &SigningKey) {
        let payload = canonical_manifest_payload(manifest);
        let sig = signing.sign(payload.as_bytes());
        manifest.signature = Some(hex::encode(sig.to_bytes()));
    }

    fn temp_dir(prefix: &str) -> PathBuf {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("{}_{}_{}", prefix, std::process::id(), nonce));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn manifest_signature_verification_succeeds_and_rejects_invalid_or_tampered() {
        let (signing, pub_hex) = test_keypair(0x42);
        let (_other_signing, other_pub_hex) = test_keypair(0x99);

        let mut manifest = UpdateManifest {
            version: "2.3.0".to_string(),
            notes: "Release notes\nLine 2".to_string(),
            url: "https://github.com/dinochi308/Vela/releases/download/v2.3.0/vela.exe".to_string(),
            sha256: "a".repeat(64),
            pub_date: Some("2026-12-15T12:00:00Z".to_string()),
            signature: None,
        };

        // Missing signature fails
        let missing_err = verify_manifest_signature(&manifest, Some(&pub_hex)).unwrap_err();
        assert!(missing_err.contains("signature"));

        // Malformed signature fails
        manifest.signature = Some("not-valid-hex".to_string());
        assert!(verify_manifest_signature(&manifest, Some(&pub_hex)).is_err());
        manifest.signature = Some("ab".repeat(32)); // wrong length (32 bytes instead of 64)
        assert!(verify_manifest_signature(&manifest, Some(&pub_hex)).is_err());

        // Valid signature passes
        sign_manifest(&mut manifest, &signing);
        assert!(verify_manifest_signature(&manifest, Some(&pub_hex)).is_ok());

        // Wrong public key fails
        assert!(verify_manifest_signature(&manifest, Some(&other_pub_hex)).is_err());

        // Tampering ANY signed field fails verification
        let mut tampered_ver = manifest.clone();
        tampered_ver.version = "2.3.1".to_string();
        assert!(verify_manifest_signature(&tampered_ver, Some(&pub_hex)).is_err());

        let mut tampered_url = manifest.clone();
        tampered_url.url = "https://evil.example/vela.exe".to_string();
        assert!(verify_manifest_signature(&tampered_url, Some(&pub_hex)).is_err());

        let mut tampered_sha = manifest.clone();
        tampered_sha.sha256 = "b".repeat(64);
        assert!(verify_manifest_signature(&tampered_sha, Some(&pub_hex)).is_err());

        let mut tampered_date = manifest.clone();
        tampered_date.pub_date = Some("2026-12-16T00:00:00Z".to_string());
        assert!(verify_manifest_signature(&tampered_date, Some(&pub_hex)).is_err());

        let mut tampered_notes = manifest.clone();
        tampered_notes.notes = "Injected notes".to_string();
        assert!(verify_manifest_signature(&tampered_notes, Some(&pub_hex)).is_err());
    }

    #[test]
    fn verify_staged_exe_before_apply_rejects_tampered_binary() {
        let dir = temp_dir("vela_reverify");
        let updates = dir.join("updates");
        fs::create_dir_all(&updates).unwrap();
        let staged = updates.join("staged-2.3.0.exe");
        fs::write(&staged, b"VERIFIED_BINARY_BYTES").unwrap();
        let expected_sha = compute_file_sha256(&staged).unwrap();

        // Untampered binary passes
        assert!(verify_staged_exe_before_apply(&updates, &staged, &expected_sha).is_ok());

        // Simulate same-user tampering between download and apply
        fs::write(&staged, b"TAMPERED_BINARY_BYTES").unwrap();
        let err = verify_staged_exe_before_apply(&updates, &staged, &expected_sha).unwrap_err();
        assert!(err.contains("SHA-256 checksum mismatch"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn extract_exe_from_zip_enforces_uncompressed_size_limit() {
        use zip::write::SimpleFileOptions;
        use zip::{CompressionMethod, ZipWriter};

        let dir = temp_dir("vela_zip_limit");
        let zip_path = dir.join("update.zip");
        let dest_ok = dir.join("ok.exe");
        let dest_bomb = dir.join("bomb.exe");

        // Build a real deflate-compressed zip with a 4 KiB highly compressible payload
        {
            let file = File::create(&zip_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let options =
                SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            writer.start_file("vela.exe", options).unwrap();
            writer.write_all(&vec![b'A'; 4096]).unwrap();
            writer.finish().unwrap();
        }

        // Within limit succeeds
        assert!(extract_exe_from_zip_with_limit(&zip_path, &dest_ok, 8192).is_ok());
        assert_eq!(fs::read(&dest_ok).unwrap().len(), 4096);

        // Exceeding limit is rejected and leaves no output file
        let err = extract_exe_from_zip_with_limit(&zip_path, &dest_bomb, 1024).unwrap_err();
        assert!(err.contains("exceeds maximum allowed size"));
        assert!(!dest_bomb.exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn verify_apply_helper_started_detects_immediate_exit_failure() {
        use std::process::Stdio;
        let mut child = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-NonInteractive", "-Command", "exit 1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .spawn()
            .expect("spawn powershell");

        let res = verify_apply_helper_started(&mut child, Duration::from_secs(3));
        assert!(res.is_err());
        assert!(res.unwrap_err().contains("exit code 1"));
    }

    #[cfg(windows)]
    #[test]
    fn windows_apply_script_rolls_back_from_bak_on_replace_failure() {
        use std::os::windows::fs::OpenOptionsExt;

        let dir = temp_dir("vela_rollback");
        let target = dir.join("vela-dummy.exe");
        let staged = dir.join("staged-2.3.0.exe");
        let backup = dir.join("vela-dummy.exe.bak");
        fs::write(&target, b"OLD_BINARY_V210").unwrap();
        fs::write(&staged, b"NEW_BINARY_V230").unwrap();

        // Hold an exclusive lock on staged so PowerShell Copy-Item fails after backing up target
        let _lock = fs::OpenOptions::new()
            .read(true)
            .write(true)
            .share_mode(0)
            .open(&staged)
            .expect("lock staged file");

        let script = build_windows_apply_script_with_retries(999_999, &target, &staged, false, 2, 50);
        let script_path = dir.join("apply-rollback-test.ps1");
        fs::write(&script_path, script).unwrap();

        let status = std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
            ])
            .arg(&script_path)
            .status()
            .expect("powershell failed");

        assert_eq!(status.code(), Some(1), "failed apply script must exit with code 1");
        assert!(backup.exists(), "backup .bak file should exist after rollback");
        assert_eq!(fs::read(&backup).unwrap(), b"OLD_BINARY_V210");
        assert_eq!(
            fs::read(&target).unwrap(),
            b"OLD_BINARY_V210",
            "target binary must be preserved/restored from .bak on replace failure"
        );
        assert!(!script_path.exists(), "script should self-clean in finally");

        drop(_lock);
        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn download_and_stage_update_can_be_canceled_and_cleans_up_temp_files() {
        use std::io::{BufRead, BufReader};
        use std::net::TcpListener;

        let (signing, pub_hex) = test_keypair(0x77);
        let payload = vec![b'X'; 256 * 1024];
        let mut hasher = Sha256::new();
        hasher.update(&payload);
        let good_sha = hex::encode(hasher.finalize());

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let port = listener.local_addr().unwrap().port();
        let payload_clone = payload.clone();
        let stop_server = std::sync::Arc::new(AtomicBool::new(false));
        let stop_server_clone = std::sync::Arc::clone(&stop_server);

        let server = std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                let _ = stream.set_write_timeout(Some(Duration::from_millis(200)));
                {
                    let mut reader = BufReader::new(stream.try_clone().unwrap());
                    let mut line = String::new();
                    while reader.read_line(&mut line).unwrap_or(0) > 2 {
                        line.clear();
                    }
                }
                let header = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    payload_clone.len()
                );
                let _ = stream.write_all(header.as_bytes());
                for chunk in payload_clone.chunks(8192) {
                    if stop_server_clone.load(AtomicOrdering::SeqCst) {
                        break;
                    }
                    if stream.write_all(chunk).is_err() {
                        break;
                    }
                    let _ = stream.flush();
                    std::thread::sleep(Duration::from_millis(2));
                }
            }
        });

        let mut manifest = UpdateManifest {
            version: "2.3.0".to_string(),
            notes: "Cancel test".to_string(),
            url: format!("http://127.0.0.1:{}/vela-2.3.0.exe", port),
            sha256: good_sha,
            pub_date: Some("2026-12-15T00:00:00Z".to_string()),
            signature: None,
        };
        sign_manifest(&mut manifest, &signing);

        let dir = temp_dir("vela_cancel");
        let updates_dir = dir.join("updates");
        let cancel_flag = AtomicBool::new(false);
        let manifest_url = format!("http://127.0.0.1:{}/manifest.json", port);

        let res = download_and_stage_update_with_options(
            &manifest,
            "2.2.0",
            Some(&manifest_url),
            Some(&pub_hex),
            &updates_dir,
            Some(&cancel_flag),
            |_downloaded, _total| {
                // Trigger cancellation immediately on first progress chunk
                cancel_flag.store(true, AtomicOrdering::SeqCst);
            },
        )
        .await;

        assert!(res.is_err());
        assert!(res.unwrap_err().contains("canceled"));

        let remaining: Vec<_> = fs::read_dir(&updates_dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .collect();
        assert!(
            remaining.is_empty(),
            "all temporary download/staged files must be removed after cancel"
        );

        stop_server.store(true, AtomicOrdering::SeqCst);
        let _ = server.join();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn url_validation_enforces_https_and_loopback_only() {
        assert!(validate_update_url("https://github.com/dinochi308/Vela/releases/latest/download/update-manifest.json", true).is_ok());
        assert!(validate_update_url("http://127.0.0.1:8787/manifest.json", true).is_ok());
        assert!(validate_update_url("http://localhost:8787/manifest.json", true).is_ok());
        // Remote http rejected
        assert!(validate_update_url("http://example.com/manifest.json", true).is_err());
        // Loopback http rejected when allow_loopback_http is false (HTTPS manifest downgrade)
        assert!(validate_update_url("http://127.0.0.1:8787/vela.exe", false).is_err());
        // Non-http schemes & credentials rejected
        assert!(validate_update_url("file:///C:/Windows/cmd.exe", true).is_err());
        assert!(validate_update_url("javascript:alert(1)", true).is_err());
        assert!(validate_update_url("https://user:pass@example.com/m.json", true).is_err());
    }

    #[test]
    fn download_url_prevents_https_to_http_downgrade() {
        let https_manifest = Url::parse("https://example.com/manifest.json").unwrap();
        assert!(validate_download_url(&https_manifest, "https://example.com/vela.exe").is_ok());
        assert!(validate_download_url(&https_manifest, "http://127.0.0.1:8080/vela.exe").is_err());

        let local_manifest = Url::parse("http://127.0.0.1:8080/manifest.json").unwrap();
        assert!(validate_download_url(&local_manifest, "http://127.0.0.1:8080/vela.exe").is_ok());
    }

    #[test]
    fn semver_comparison_and_version_sanitization() {
        assert!(is_newer_version("2.1.0", "2.2.0"));
        assert!(is_newer_version("2.2.0-beta.1", "2.2.0"));
        assert!(!is_newer_version("2.2.0", "2.2.0"));
        assert!(!is_newer_version("2.2.0", "2.1.9"));

        assert_eq!(sanitize_version_for_filename("v2.2.0").unwrap(), "2.2.0");
        assert!(sanitize_version_for_filename("../evil").is_err());
        assert!(sanitize_version_for_filename("2.2.0/../../x").is_err());
        assert!(sanitize_version_for_filename("").is_err());
    }

    #[test]
    fn sha256_validation_and_file_hashing() {
        let dir = temp_dir("vela_sha");
        let file = dir.join("sample.bin");
        fs::write(&file, b"vela-update-payload").unwrap();

        let digest = compute_file_sha256(&file).unwrap();
        assert_eq!(digest.len(), 64);
        assert_eq!(validate_sha256_hex(&digest.to_uppercase()).unwrap(), digest);
        assert!(validate_sha256_hex("not-a-hash").is_err());
        assert!(validate_sha256_hex(&"z".repeat(64)).is_err());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn recovery_drafts_roundtrip_and_clear() {
        let dir = temp_dir("vela_drafts");
        let drafts = vec![RecoveryDraft {
            id: "untitled-1".to_string(),
            name: "untitled-1.md".to_string(),
            display_name: Some("Meeting Notes".to_string()),
            content: "# Draft\nUnsaved work".to_string(),
            last_modified: "2026-12-15 10:00".to_string(),
            is_dirty: true,
        }];

        save_recovery_drafts(&dir, &drafts).unwrap();
        let loaded = load_recovery_drafts(&dir);
        assert_eq!(loaded, drafts);

        clear_recovery_drafts(&dir);
        assert!(load_recovery_drafts(&dir).is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn ensure_path_within_dir_blocks_escape() {
        let root = temp_dir("vela_sandbox");
        let updates = root.join("updates");
        fs::create_dir_all(&updates).unwrap();
        let inside = updates.join("staged-2.2.0.exe");
        let outside = root.join("outside.exe");
        fs::write(&inside, b"ok").unwrap();
        fs::write(&outside, b"nope").unwrap();

        assert!(ensure_path_within_dir(&updates, &inside).is_ok());
        assert!(ensure_path_within_dir(&updates, &outside).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[cfg(windows)]
    #[test]
    fn windows_apply_script_replaces_binary_cleanly() {
        let dir = temp_dir("vela_apply");
        let target = dir.join("vela-dummy.exe");
        let staged = dir.join("staged-2.2.0.exe");
        fs::write(&target, b"OLD_BINARY_V210").unwrap();
        fs::write(&staged, b"NEW_BINARY_V220").unwrap();

        // Use a non-existent PID (999999) so the wait loop finishes immediately
        let script = build_windows_apply_script(999_999, &target, &staged, false);
        let script_path = dir.join("apply-test.ps1");
        fs::write(&script_path, script).unwrap();

        let status = std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
            ])
            .arg(&script_path)
            .status()
            .expect("powershell failed");

        assert!(status.success(), "apply script should succeed");
        assert_eq!(fs::read(&target).unwrap(), b"NEW_BINARY_V220");
        assert!(!staged.exists(), "staged file should be cleaned up");
        assert!(!dir.join("vela-dummy.exe.bak").exists(), "backup should be cleaned up after success");

        let _ = fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn end_to_end_local_http_mock_server_check_download_verify_and_apply() {
        use std::io::{BufRead, BufReader};
        use std::net::TcpListener;
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;

        let (signing, pub_hex) = test_keypair(0x55);
        let payload_bytes = b"MOCK_VELA_2_3_0_EXECUTABLE_PAYLOAD_DATA_1234567890".to_vec();
        let mut hasher = Sha256::new();
        hasher.update(&payload_bytes);
        let good_sha = hex::encode(hasher.finalize());
        let bad_sha = "0".repeat(64);

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let port = listener.local_addr().unwrap().port();
        let binary_hits = Arc::new(AtomicUsize::new(0));
        let hits_clone = Arc::clone(&binary_hits);
        let payload_clone = payload_bytes.clone();

        let mut good_manifest = UpdateManifest {
            version: "2.3.0".to_string(),
            notes: "Mock update".to_string(),
            url: format!("http://127.0.0.1:{}/vela-2.3.0.exe", port),
            sha256: good_sha.clone(),
            pub_date: Some("2026-12-15T10:00:00Z".to_string()),
            signature: None,
        };
        sign_manifest(&mut good_manifest, &signing);
        let good_manifest_json = serde_json::to_string(&good_manifest).unwrap();

        let mut bad_sha_manifest = UpdateManifest {
            version: "2.3.0".to_string(),
            notes: "Bad SHA".to_string(),
            url: format!("http://127.0.0.1:{}/vela-2.3.0.exe", port),
            sha256: bad_sha,
            pub_date: Some("2026-12-15T10:00:00Z".to_string()),
            signature: None,
        };
        sign_manifest(&mut bad_sha_manifest, &signing);
        let bad_sha_manifest_json = serde_json::to_string(&bad_sha_manifest).unwrap();

        let unsigned_manifest_json = serde_json::to_string(&UpdateManifest {
            signature: None,
            ..good_manifest.clone()
        })
        .unwrap();

        // Spawn lightweight local HTTP mock server for 5 requests
        let server = std::thread::spawn(move || {
            for _ in 0..5 {
                let Ok((mut stream, _)) = listener.accept() else {
                    break;
                };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut request_line = String::new();
                let _ = reader.read_line(&mut request_line);
                // Drain remaining request headers
                let mut line = String::new();
                while reader.read_line(&mut line).unwrap_or(0) > 2 {
                    line.clear();
                }

                let path = request_line.split_whitespace().nth(1).unwrap_or("/");
                match path {
                    "/manifest.json" => {
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            good_manifest_json.len(),
                            good_manifest_json
                        );
                        let _ = stream.write_all(resp.as_bytes());
                    }
                    "/bad-manifest.json" => {
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            bad_sha_manifest_json.len(),
                            bad_sha_manifest_json
                        );
                        let _ = stream.write_all(resp.as_bytes());
                    }
                    "/unsigned-manifest.json" => {
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            unsigned_manifest_json.len(),
                            unsigned_manifest_json
                        );
                        let _ = stream.write_all(resp.as_bytes());
                    }
                    "/vela-2.3.0.exe" => {
                        hits_clone.fetch_add(1, Ordering::SeqCst);
                        let header = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            payload_clone.len()
                        );
                        let _ = stream.write_all(header.as_bytes());
                        let _ = stream.write_all(&payload_clone);
                    }
                    _ => {
                        let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    }
                }
            }
        });

        let dir = temp_dir("vela_e2e_http");
        let updates_dir = dir.join("updates");

        // 0. Unsigned manifest must be rejected
        let unsigned_url = format!("http://127.0.0.1:{}/unsigned-manifest.json", port);
        let unsigned_err = check_for_update_with_key("2.2.0", Some(&unsigned_url), Some(&pub_hex))
            .await
            .unwrap_err();
        assert!(unsigned_err.contains("signature"));

        // 1. Check update: discovers 2.3.0 without downloading binary
        let manifest_url = format!("http://127.0.0.1:{}/manifest.json", port);
        let found = check_for_update_with_key("2.2.0", Some(&manifest_url), Some(&pub_hex))
            .await
            .expect("check should succeed")
            .expect("should find 2.3.0");
        assert_eq!(found.version, "2.3.0");
        assert_eq!(
            binary_hits.load(Ordering::SeqCst),
            0,
            "check_for_update must NOT auto-download the binary"
        );

        // 2. Download + signature & SHA-256 verify with progress events
        let mut progress_ticks = 0usize;
        let mut last_downloaded = 0u64;
        let staged_path = download_and_stage_update_with_options(
            &found,
            "2.2.0",
            Some(&manifest_url),
            Some(&pub_hex),
            &updates_dir,
            None,
            |downloaded, total| {
                progress_ticks += 1;
                last_downloaded = downloaded;
                assert_eq!(total, Some(payload_bytes.len() as u64));
            },
        )
        .await
        .expect("download & verify should succeed");

        assert!(progress_ticks > 0);
        assert_eq!(last_downloaded, payload_bytes.len() as u64);
        assert_eq!(fs::read(&staged_path).unwrap(), payload_bytes);

        // 3. Bad checksum manifest (even when validly signed) must be rejected cleanly
        let bad_url = format!("http://127.0.0.1:{}/bad-manifest.json", port);
        let bad_manifest = check_for_update_with_key("2.2.0", Some(&bad_url), Some(&pub_hex))
            .await
            .unwrap()
            .unwrap();
        let bad_res = download_and_stage_update_with_options(
            &bad_manifest,
            "2.2.0",
            Some(&bad_url),
            Some(&pub_hex),
            &updates_dir,
            None,
            |_, _| {},
        )
        .await;
        assert!(bad_res.is_err());
        assert!(bad_res.unwrap_err().contains("SHA-256 checksum mismatch"));

        // 4. Offline / unreachable endpoint returns clean error
        let offline_res = check_for_update_with_key(
            "2.2.0",
            Some("http://127.0.0.1:1/manifest.json"),
            Some(&pub_hex),
        )
        .await;
        assert!(offline_res.is_err());

        // 5. Re-verify staged binary SHA-256 before apply, then apply in-place (Windows PowerShell helper)
        verify_staged_exe_before_apply(&updates_dir, &staged_path, &good_sha)
            .expect("staged exe re-verification before apply should succeed");

        #[cfg(windows)]
        {
            let target_exe = dir.join("Vela.exe");
            fs::write(&target_exe, b"OLD_VELA_2_2_0").unwrap();
            let script = build_windows_apply_script(999_999, &target_exe, &staged_path, false);
            let script_path = dir.join("apply-e2e.ps1");
            fs::write(&script_path, script).unwrap();
            let status = std::process::Command::new("powershell.exe")
                .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"])
                .arg(&script_path)
                .status()
                .expect("powershell run");
            assert!(status.success());
            assert_eq!(fs::read(&target_exe).unwrap(), payload_bytes);
        }

        let _ = server.join();
        let _ = fs::remove_dir_all(&dir);
    }
}
