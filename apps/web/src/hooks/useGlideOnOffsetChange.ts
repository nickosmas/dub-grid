import { useLayoutEffect, type RefObject } from "react";

/** A jump smaller than this isn't seen; a bigger one than the limit is a new layout, not a move. */
const MIN_GLIDE_PX = 8;
const MAX_GLIDE_PX = 240;

/**
 * When something above the page's content comes or goes, the content moves to
 * its new place at once in the layout and is drawn gliding there, on the
 * compositor, so the grid below never lays out again for it.
 */
export function glide(elements: Iterable<Element>, fromPx: number): void {
  if (Math.abs(fromPx) < MIN_GLIDE_PX || Math.abs(fromPx) > MAX_GLIDE_PX) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  for (const element of elements) {
    element.animate?.([{ transform: `translateY(${fromPx}px)` }, { transform: "none" }], {
      duration: 200,
      easing: "cubic-bezier(0.2, 0, 0, 1)",
    });
  }
}

/**
 * Glides `content` and everything after `chrome` when the content's own offset
 * inside `chrome` changes, as it does when a banner above it comes or goes.
 * Only at the top of the page: scrolled down, the browser holds the grid still.
 */
export function useGlideOnOffsetChange(
  chromeRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  active: boolean,
): void {
  useLayoutEffect(() => {
    const chrome = chromeRef.current;
    const content = contentRef.current;
    if (!active || !chrome || !content || typeof ResizeObserver === "undefined") return;
    let offset = content.offsetTop;
    let width = chrome.clientWidth;
    const observer = new ResizeObserver(() => {
      const delta = offset - content.offsetTop;
      const resized = chrome.clientWidth !== width;
      offset = content.offsetTop;
      width = chrome.clientWidth;
      if (delta === 0 || resized || window.scrollY > MIN_GLIDE_PX) return;
      const below: Element[] = [content];
      for (let next = chrome.nextElementSibling; next; next = next.nextElementSibling) {
        below.push(next);
      }
      glide(below, delta);
    });
    observer.observe(chrome);
    return () => observer.disconnect();
  }, [active, chromeRef, contentRef]);
}
