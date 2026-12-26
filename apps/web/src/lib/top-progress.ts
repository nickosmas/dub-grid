/**
 * What the page's one top progress bar follows: anything loading on screen, and
 * a move to another page that is still on its way.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
const waits = new Set<symbol>();
let pendingPath: string | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;

/** A move that never lands (sent back to the same page, offline) stops showing after this. */
export const PENDING_NAVIGATION_LIMIT_MS = 15_000;

const emit = () => listeners.forEach((listener) => listener());

export function subscribeTopProgress(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isTopProgressActive(): boolean {
  return waits.size > 0 || pendingPath !== null;
}

/** Marks one load as running; the returned function ends it. */
export function startTopProgress(): () => void {
  const wait = Symbol("wait");
  waits.add(wait);
  emit();
  return () => {
    if (waits.delete(wait)) emit();
  };
}

/** The page being opened, so the navigation can mark it before it arrives. */
export function getPendingPath(): string | null {
  return pendingPath;
}

function setPendingPath(next: string | null): void {
  if (pendingTimer) clearTimeout(pendingTimer);
  pendingTimer = next === null ? null : setTimeout(settleNavigation, PENDING_NAVIGATION_LIMIT_MS);
  if (next === pendingPath) return;
  pendingPath = next;
  emit();
}

/** Called by Next as a navigation starts. A change of query alone is not a new page. */
export function beginNavigation(href: string): void {
  const { pathname, origin } = new URL(href, window.location.href);
  if (origin !== window.location.origin) return;
  setPendingPath(pathname === window.location.pathname ? null : pathname);
}

export function settleNavigation(): void {
  setPendingPath(null);
}
