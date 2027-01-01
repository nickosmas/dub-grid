"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentProps, type ComponentType } from "react";
import type PrintScheduleView from "@/components/PrintScheduleView";
import { LazyPrintFallback } from "@/components/ui/lazy-fallback";

type PrintViewProps = ComponentProps<typeof PrintScheduleView>;

const DynamicPrintView = dynamic(() => import("@/components/PrintScheduleView"), {
  ssr: false,
  loading: LazyPrintFallback,
});

let loadedView: ComponentType<PrintViewProps> | null = null;
// Kept so the browser still has the logo the moment the pages are drawn.
let logo: HTMLImageElement | null = null;

/** Fetches the preview ahead, so the browser's own Print can draw it at once. */
export async function preloadPrintView(): Promise<void> {
  if (loadedView) return;
  logo ??= new Image();
  logo.src = "/lockup.png";
  loadedView = (await import("@/components/PrintScheduleView")).default;
}

export function isPrintViewLoaded(): boolean {
  return loadedView !== null;
}

/** The print preview, drawn in the same pass when it has been fetched already. */
export default function PrintScheduleViewLazy(props: PrintViewProps) {
  const [View] = useState<ComponentType<PrintViewProps>>(() => loadedView ?? DynamicPrintView);
  return <View {...props} />;
}
