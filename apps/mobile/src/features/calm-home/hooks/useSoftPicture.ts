import { useEffect, useState } from "react";
import { pngUri } from "../lib/png";
import { veiled } from "../lib/scene-tone";
import { softCopy, type SoftPlace } from "../lib/soft-copy";
import type { CalmSky } from "./useCalmSky";

/** Long enough that painting it never holds up the calm page coming in. */
const AHEAD_MS = 700;
/** The last few scenes, so opening the week again, or Team, paints nothing. */
const KEPT = 4;
const painted = new Map<string, string>();

function softUri(sky: CalmSky, accent: string | null, place: SoftPlace, key: string): string {
  const known = painted.get(key);
  if (known) return known;
  const uri = pngUri(veiled(softCopy(sky.art.markup, accent, sky.dark, place), sky.tone));
  painted.set(key, uri);
  const [oldest] = painted.keys();
  if (painted.size > KEPT && oldest) painted.delete(oldest);
  return uri;
}

/**
 * The picture gone soft, as one small still image (owner, 2026-12-17): painted
 * once per scene shortly after the calm page settles, so the week opens over it
 * at once, or straight away when a week is already open. Null until then.
 */
export function useSoftPicture(
  sky: CalmSky,
  accent: string | null,
  place: SoftPlace | null,
  isNeeded: boolean,
): string | null {
  const key = place
    ? [
        sky.art.markup,
        accent,
        sky.dark?.deep,
        place.size.width,
        place.size.height,
        Math.round(place.bottom),
        Math.round(place.drop),
      ].join("|")
    : null;
  const [soft, setSoft] = useState<{ key: string; uri: string } | null>(null);
  useEffect(() => {
    if (!key || !place) return;
    const timer = setTimeout(
      () => setSoft({ key, uri: softUri(sky, accent, place, key) }),
      isNeeded ? 0 : AHEAD_MS,
    );
    return () => clearTimeout(timer);
    // The key holds everything the painting reads.
  }, [isNeeded, key]);
  // Never another scene's: its tone might not hold this one's words.
  return soft?.key === key ? (soft?.uri ?? null) : null;
}
