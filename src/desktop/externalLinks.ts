// Pure logic for deciding whether a rendered markdown link points outside
// the app and must be handed to the system browser (Tauri equivalent of the
// Electron shell's setWindowOpenHandler -> shell.openExternal).

export function isExternalHttpLink(
  href: string | null | undefined,
  currentOrigin: string
): boolean {
  if (!href || href.startsWith('#')) return false;
  let url: URL;
  try {
    url = new URL(href, currentOrigin);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  return url.origin !== currentOrigin;
}

/**
 * Capture-phase document click listener: anchors to external http(s)
 * targets are intercepted and passed to the shell opener; anchors inside
 * the app (in-document heading anchors, same-origin links, non-http
 * schemes) keep their default behavior. Returns an unsubscribe function.
 */
export function installExternalLinkHandler(open: (url: string) => void): () => void {
  const onClick = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
    const anchor = (e.target as HTMLElement | null)?.closest?.('a[href]');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!isExternalHttpLink(href, window.location.origin)) return;
    e.preventDefault();
    open(href as string);
  };
  document.addEventListener('click', onClick, true);
  return () => document.removeEventListener('click', onClick, true);
}
