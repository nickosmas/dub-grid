"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { PortalPlace } from "./navigation";
import { placeFromSearch, placeToSearch } from "./portal-address";

const CHANGED = "dg:gm-address";
const DEPTH = "dgGmDepth";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(CHANGED, listener);
  };
}

/** How many portal pages lie behind this one in the tab's history. */
function depth(): number {
  const value = (window.history.state as Record<string, unknown> | null)?.[DEPTH];
  return typeof value === "number" ? value : 0;
}

function write(kind: "pushState" | "replaceState", place: PortalPlace, at: number) {
  window.history[kind](
    { ...(window.history.state as object | null), [DEPTH]: at },
    "",
    `${window.location.pathname}${placeToSearch(place)}`,
  );
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The portal's place, held by the address: a refresh, a shared link and the
 * browser's own Back and Forward all keep to it.
 */
export function usePortalAddress() {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const place = useMemo(() => placeFromSearch(search), [search]);
  const push = useCallback((next: PortalPlace) => write("pushState", next, depth() + 1), []);
  const replace = useCallback((next: PortalPlace) => write("replaceState", next, depth()), []);
  /** The page before this one, or `parent` when this one was opened from a link. */
  const back = useCallback((parent: PortalPlace) => {
    if (depth() > 0) window.history.back();
    else write("replaceState", parent, 0);
  }, []);
  return { place, push, replace, back };
}
