"use client";

import { useEffect, useState, type ComponentProps } from "react";
import type { default as ShiftEditPanelComponent } from "@/components/ShiftEditPanel";
import { toast } from "sonner";
import { useLatestRef } from "@/hooks/useLatestRef";
import { LazyProgressFallback } from "@/components/ui/lazy-fallback";

type ShiftEditPanelType = typeof ShiftEditPanelComponent;
type Props = ComponentProps<ShiftEditPanelType>;

let loaded: ShiftEditPanelType | null = null;
let loading: Promise<ShiftEditPanelType> | null = null;

function load() {
  loading ??= import("@/components/ShiftEditPanel").then(
    (mod) => {
      loaded = mod.default;
      return mod.default;
    },
    (error: unknown) => {
      // Kept, a failed download would answer every later click.
      loading = null;
      throw error;
    },
  );
  return loading;
}

// Kick the download as soon as the schedule bundle evaluates in the browser,
// so the editor is normally in hand before the first cell click.
if (typeof window !== "undefined") {
  // The first click tries again and says when it can't.
  load().catch(() => undefined);
}

/**
 * Code-splits the shift editor without a Suspense boundary on the click path.
 * `next/dynamic` always suspends once per page load, even with the chunk
 * cached, which costs a fallback commit plus a deferred retry render before
 * the panel appears. Once the module is loaded this renders it synchronously
 * in the same commit as the click.
 */
export default function ShiftEditPanelLazy(props: Props) {
  // Initializer form: a component is a function, and useState would otherwise
  // call it as a lazy initializer.
  const [Panel, setPanel] = useState<ShiftEditPanelType | null>(() => loaded);

  const onCloseRef = useLatestRef(props.onClose);

  useEffect(() => {
    if (Panel) return;
    let cancelled = false;
    load()
      .catch(() => load())
      .then(
        (component) => {
          if (!cancelled) setPanel(() => component);
        },
        () => {
          if (cancelled) return;
          toast.error("Couldn't open this day. Check your connection, then try again.");
          onCloseRef.current();
        },
      );
    return () => {
      cancelled = true;
    };
  }, [Panel, onCloseRef]);

  if (!Panel) return <LazyProgressFallback />;
  return <Panel {...props} />;
}
