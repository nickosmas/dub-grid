"use client";

import { useEffect } from "react";
import { startTopProgress } from "@/lib/top-progress";

/**
 * Says something on the page is loading. Every one of these drives the same bar
 * (`TopProgressBar`, in the root layout), so a load that passes from one view to
 * the next reads as one bar rather than starting over.
 */
export default function ProgressBar({ loading }: { loading: boolean }) {
  useEffect(() => (loading ? startTopProgress() : undefined), [loading]);
  return null;
}
