"use client";

import { Component, type ReactNode } from "react";
import * as Sentry from "@/lib/sentry";

/** Keeps a fault in the printed schedule from taking the page down, and prints the fallback. */
export class PrintBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; onFault?: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    Sentry.captureException(error, { extra: { context: "print-schedule" } });
    this.props.onFault?.();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
