"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/Button";
import { CloseButton } from "@/components/ui/CloseButton";
import { useMediaQuery, MOBILE } from "@/hooks";
import { useSlideoverClose } from "@/hooks/useSlideoverClose";

/**
 * A team card's whole list, in the app's floating slide-over: title and
 * subtitle, close, Escape and the backdrop, Back on a phone. Mount it only
 * while open, since it locks the page's scroll for as long as it is mounted.
 */
export default function TeamPanel({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const isMobile = useMediaQuery(MOBILE);
  const { closing, close, panelProps } = useSlideoverClose(onClose);
  return createPortal(
    <>
      <div className={`dg-panel-overlay${closing ? " closing" : ""}`} onClick={close} />
      <div
        {...panelProps}
        className={`dg-panel dg-panel--wide${closing ? " closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div
          style={{
            alignItems: "center",
            background: "var(--dg-color-surface)",
            display: "flex",
            flexShrink: 0,
            gap: 12,
            padding: isMobile ? "16px 16px 8px" : "20px 20px 12px",
          }}
        >
          {isMobile ? (
            <Button
              type="button"
              onClick={close}
              aria-label="Back"
              className="dg-btn dg-btn-ghost"
              style={{ height: 36, padding: 0, width: 36 }}
            >
              <ChevronLeft size={20} aria-hidden />
            </Button>
          ) : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dg-overlay-title">{title}</div>
            <div className="dg-overlay-subtitle dg-tabular-nums">{subtitle}</div>
          </div>
          {isMobile ? null : <CloseButton size="lg" onClick={close} aria-label="Close" />}
        </div>
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: isMobile ? "4px 16px 16px" : "4px 20px 20px",
          }}
        >
          {children}
        </div>
      </div>
    </>,
    document.body,
  );
}
