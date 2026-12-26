"use client";

import { useEffect } from "react";
import type { PortalPlace } from "./navigation";

export interface RecentPlace {
  key: string;
  title: string;
  subtitle: string;
  place: PortalPlace;
}

const STORAGE_KEY = "dg_gm_recent";
const KEPT = 6;

/** What was opened lately in this tab. It goes when the tab closes. */
export function readRecent(userId: string | null): RecentPlace[] {
  if (!userId || typeof window === "undefined") return [];
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "null") as {
      userId: string;
      places: RecentPlace[];
    } | null;
    return stored?.userId === userId ? stored.places : [];
  } catch {
    return [];
  }
}

export function useRemember(userId: string | null, entry: RecentPlace | null) {
  const key = entry?.key;
  const title = entry?.title;
  useEffect(() => {
    if (!userId || !entry) return;
    const places = [entry, ...readRecent(userId).filter((other) => other.key !== entry.key)];
    try {
      window.sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ userId, places: places.slice(0, KEPT) }),
      );
    } catch {
      // Without storage there is simply nothing to come back to.
    }
    // The entry is rebuilt every render; its key and title are what identify it.
  }, [userId, key, title]);
}
