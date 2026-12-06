// Pure version comparison and "what's new" first-run gating. Storage access
// is injected so tests can run against fake storage. Multi-window safety:
// a short-lived lock in storage makes the second window skip the dialog
// while the first one is showing it.

export const WHATS_NEW_SEEN_KEY = 'vela.whats-new.seen-version';
export const WHATS_NEW_LOCK_KEY = 'vela.whats-new.lock';
const WHATS_NEW_LOCK_TTL_MS = 5000;

/**
 * Content revision of the current build's What's New text. Same app version
 * with a changed revision (or a legacy seen value without a revision) shows
 * the dialog once again. Bump this string when the built-in changelog entry
 * for the current version is revised.
 */
export const WHATS_NEW_CONTENT_REVISION = '2026-12-04-final';
const SEEN_REVISION_SEPARATOR = '#';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type VersionTriple = readonly [number, number, number];

/**
 * Compares dotted numeric versions ('2.0.0'). Non-numeric suffixes
 * ('2.1.0-beta') compare less than their plain counterpart. Returns a
 * negative number when a < b, 0 when equal, positive when a > b.
 */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string): { nums: number[]; prerelease: boolean } => {
    const [core, ...rest] = v.trim().split('-');
    const nums = core
      .split('.')
      .map((part) => (/^\d+$/.test(part) ? Number(part) : 0));
    return { nums, prerelease: rest.length > 0 };
  };
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < len; i++) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na !== nb) return na - nb;
  }
  if (pa.prerelease !== pb.prerelease) return pa.prerelease ? -1 : 1;
  return 0;
}

/**
 * Splits a stored seen value into its version and optional content revision.
 * Legacy values ('2.0.0') have revision === null; current values are
 * '2.0.0#2026-12-04-final'.
 */
export function parseSeenWhatsNewValue(
  seen: string | null
): { version: string; revision: string | null } {
  if (!seen) return { version: '', revision: null };
  const idx = seen.indexOf(SEEN_REVISION_SEPARATOR);
  if (idx === -1) return { version: seen.trim(), revision: null };
  return {
    version: seen.slice(0, idx).trim(),
    revision: seen.slice(idx + SEEN_REVISION_SEPARATOR.length),
  };
}

/**
 * Shows the dialog when the app version is newer than the stored
 * "already shown" version (or nothing is stored yet). Same version with a
 * different content revision — including legacy values with no revision —
 * also shows. Unknown stored versions never block a newer current version.
 */
export function shouldShowWhatsNew(
  seenVersion: string | null,
  currentVersion: string,
  contentRevision: string = ''
): boolean {
  const parsed = parseSeenWhatsNewValue(seenVersion);
  if (!parsed.version) return true;
  const cmp = compareVersions(currentVersion, parsed.version);
  if (cmp > 0) return true;
  if (cmp < 0) return false;
  // Same version: legacy value (no revision) or a different revision shows
  // the revised content once; the matching revision hides it.
  return parsed.revision !== contentRevision;
}

export function readSeenWhatsNewVersion(storage: StorageLike): string | null {
  try {
    return storage.getItem(WHATS_NEW_SEEN_KEY);
  } catch {
    return null;
  }
}

export function markWhatsNewShown(
  storage: StorageLike,
  version: string,
  contentRevision: string = ''
): void {
  try {
    storage.setItem(
      WHATS_NEW_SEEN_KEY,
      contentRevision ? `${version}${SEEN_REVISION_SEPARATOR}${contentRevision}` : version
    );
    storage.removeItem(WHATS_NEW_LOCK_KEY);
  } catch {
    // Storage unavailable — dialog may re-show next launch; harmless.
  }
}

/**
 * Multi-window guard: returns true when this window may show the dialog.
 * A fresh lock from another window (same version) makes it return false.
 */
export function acquireWhatsNewLock(
  storage: StorageLike,
  version: string,
  now: number
): boolean {
  try {
    const raw = storage.getItem(WHATS_NEW_LOCK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { version?: string; at?: number };
      if (
        parsed.version === version &&
        typeof parsed.at === 'number' &&
        now - parsed.at < WHATS_NEW_LOCK_TTL_MS
      ) {
        return false;
      }
    }
    storage.setItem(WHATS_NEW_LOCK_KEY, JSON.stringify({ version, at: now }));
    return true;
  } catch {
    return true;
  }
}

/**
 * Fetches release notes from the GitHub API. Returns null on any failure
 * (offline, 404, rate limit, bad payload) so the caller falls back to the
 * built-in changelog. CSP note: api.github.com must be allowed in
 * connect-src for this fetch to succeed under Tauri.
 */
export async function fetchReleaseNotes(
  apiBase = 'https://api.github.com/repos/dinochi308/Vela/releases/latest',
  fetchFn: typeof fetch = fetch
): Promise<{ version: string; notes: string } | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetchFn(apiBase, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as { tag_name?: unknown; body?: unknown };
    if (typeof data.tag_name !== 'string' || typeof data.body !== 'string') return null;
    const version = data.tag_name.replace(/^v/i, '');
    const notes = data.body.trim();
    if (!version || !notes) return null;
    return { version, notes };
  } catch {
    return null;
  }
}
