"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowDown } from "lucide-react";

const OVERFLOW_TOLERANCE = 2;
const CUE_SIZE = 48;
const CUE_EDGE_INSET = 12;

function canScrollVertically(element: HTMLElement) {
  const overflowY = window.getComputedStyle(element).overflowY;
  return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
}

/** The last child that takes up room: not the cue itself, nor anything floated over the content. */
function lastInFlow(container: Element): Element | null {
  for (let child = container.lastElementChild; child; child = child.previousElementSibling) {
    if (child.classList.contains("dg-scroll-overflow-marker")) continue;
    if (child.classList.contains("dg-scroll-overflow-cue")) continue;
    const position = window.getComputedStyle(child).position;
    if (position === "absolute" || position === "fixed") continue;
    return child;
  }
  return null;
}

/**
 * Where the content ends, in the scroller's own coordinates: the bottom of its
 * last item, not the padding or empty space after it. Wrappers holding a single
 * child are looked through so a padded inner list still counts its last item.
 */
function contentEnd(element: HTMLElement) {
  const padding = Number.parseFloat(window.getComputedStyle(element).paddingBottom) || 0;
  let end = element.scrollHeight - padding;
  let container: Element = element;
  for (let depth = 0; depth < 4 && container.childElementCount === 1; depth += 1) {
    container = container.firstElementChild as Element;
  }
  const last = lastInFlow(container);
  const lastRect = last?.getBoundingClientRect();
  if (last && lastRect && lastRect.height > 0) {
    const top = element.getBoundingClientRect().top;
    end = Math.min(end, lastRect.bottom - top + element.scrollTop);
  }
  return end;
}

/** True while some of the content still sits below the visible part. */
function hasMoreBelow(element: HTMLElement) {
  return contentEnd(element) - element.clientHeight - element.scrollTop > OVERFLOW_TOLERANCE;
}

function findScrollableTarget(root: HTMLElement) {
  const candidates = [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))].filter(
    (element) => {
      const rect = element.getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        canScrollVertically(element) &&
        element.scrollHeight - element.clientHeight > OVERFLOW_TOLERANCE
      );
    },
  );

  return (
    candidates.sort((left, right) => {
      const leftRect = left.getBoundingClientRect();
      const rightRect = right.getBoundingClientRect();
      return rightRect.width * rightRect.height - leftRect.width * leftRect.height;
    })[0] ?? null
  );
}

/**
 * A quiet, shared cue for content overlays. Mount it as a direct child of the
 * modal, sheet, panel, or popover whose scrollable descendant it should watch.
 */
export function ScrollOverflowCue({ documentViewport = false }: { documentViewport?: boolean }) {
  const markerRef = React.useRef<HTMLSpanElement>(null);
  const targetRef = React.useRef<HTMLElement | null>(null);
  const [cueBottom, setCueBottom] = React.useState<number | null>(null);

  const measure = React.useCallback(() => {
    const root = markerRef.current?.parentElement;
    if (!root) return;

    if (documentViewport) {
      const target = document.scrollingElement as HTMLElement | null;
      targetRef.current = target;
      const hasDocumentContentBelow =
        document.documentElement.scrollHeight - window.innerHeight - window.scrollY >
        OVERFLOW_TOLERANCE;
      setCueBottom(target && hasDocumentContentBelow ? 20 : null);
      return;
    }

    const currentTarget = targetRef.current;
    const target =
      currentTarget &&
      root.contains(currentTarget) &&
      canScrollVertically(currentTarget) &&
      currentTarget.scrollHeight - currentTarget.clientHeight > OVERFLOW_TOLERANCE
        ? currentTarget
        : findScrollableTarget(root);
    targetRef.current = target;

    if (!target || !hasMoreBelow(target)) {
      setCueBottom(null);
      return;
    }

    const rootRect = root.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const bottom = Math.min(
      Math.max(rootRect.bottom - targetRect.bottom + CUE_EDGE_INSET, CUE_EDGE_INSET),
      rootRect.height - CUE_SIZE - CUE_EDGE_INSET,
    );

    setCueBottom((current) =>
      current != null && Math.abs(current - bottom) < 0.5 ? current : bottom,
    );
  }, [documentViewport]);

  React.useLayoutEffect(() => {
    const root = markerRef.current?.parentElement;
    if (!root) return;

    let frame = 0;
    const scheduleMeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };

    const observationRoot = documentViewport ? document.body : root;
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(scheduleMeasure);
    const mutationObserver = new MutationObserver(() => {
      resizeObserver?.disconnect();
      resizeObserver?.observe(observationRoot);
      if (!documentViewport) {
        for (const element of observationRoot.querySelectorAll<HTMLElement>("*")) {
          if (canScrollVertically(element)) resizeObserver?.observe(element);
        }
      }
      scheduleMeasure();
    });

    resizeObserver?.observe(observationRoot);
    if (!documentViewport) {
      for (const element of observationRoot.querySelectorAll<HTMLElement>("*")) {
        if (canScrollVertically(element)) resizeObserver?.observe(element);
      }
    }
    mutationObserver.observe(observationRoot, { childList: true, subtree: true });
    root.addEventListener("scroll", scheduleMeasure, true);
    if (documentViewport) window.addEventListener("scroll", scheduleMeasure);
    window.addEventListener("resize", scheduleMeasure);
    scheduleMeasure();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      root.removeEventListener("scroll", scheduleMeasure, true);
      if (documentViewport) window.removeEventListener("scroll", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [documentViewport, measure]);

  const scrollDown = React.useCallback(() => {
    const target = targetRef.current;
    if (!target) return;

    const scrollOptions: ScrollToOptions = {
      top: Math.max((documentViewport ? window.innerHeight : target.clientHeight) * 0.72, 160),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    };
    if (documentViewport) window.scrollBy(scrollOptions);
    else target.scrollBy(scrollOptions);
  }, [documentViewport]);

  // Pinned to the window, it leaves the page's own tree: a page that is gliding
  // or fading would carry a fixed child along with it.
  const place = (cue: React.ReactElement) =>
    documentViewport ? createPortal(cue, document.body) : cue;

  return (
    <>
      <span ref={markerRef} className="dg-scroll-overflow-marker" aria-hidden="true" />
      {cueBottom != null
        ? place(
            <button
              type="button"
              className={`dg-scroll-overflow-cue no-print${documentViewport ? " dg-scroll-overflow-cue--viewport" : ""}`}
              style={documentViewport ? undefined : { bottom: cueBottom }}
              onClick={scrollDown}
              aria-label="Scroll down for more content"
            >
              <ArrowDown aria-hidden="true" size={24} strokeWidth={2.25} />
            </button>,
          )
        : null}
    </>
  );
}
