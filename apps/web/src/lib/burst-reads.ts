/**
 * Shares one lookup between requests that land together. Opening the app sends
 * six or more reads at once, each asking the same small question first.
 *
 * Only for reads whose answer may be this many milliseconds old, and never
 * where the answer decides a write.
 */
const MAX_ENTRIES = 500;

export function createBurstReads<T>(windowMs: number, clock?: () => number) {
  // Tests write through clients this process never sees, so only one that
  // brings its own clock shares anything.
  const off = process.env.NODE_ENV === "test" && !clock;
  const now = clock ?? (() => Date.now());
  const entries = new Map<string, { expiresAt: number; value: Promise<T> }>();

  return (key: string, read: () => Promise<T>): Promise<T> => {
    if (off) return read();
    const at = now();
    const found = entries.get(key);
    if (found && found.expiresAt > at) return found.value;
    if (entries.size >= MAX_ENTRIES) {
      for (const [stale, entry] of entries) if (entry.expiresAt <= at) entries.delete(stale);
      if (entries.size >= MAX_ENTRIES) entries.clear();
    }
    const value = read();
    entries.set(key, { expiresAt: at + windowMs, value });
    // A failure is answered once and asked again next time.
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  };
}
