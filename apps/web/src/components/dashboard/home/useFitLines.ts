import { useLayoutEffect, useRef } from "react";

/** How far the text may shrink before it stops and wraps a third line. */
export const MIN_FIT_SCALE = 0.5;
const STEP = 0.04;

/**
 * The scale that keeps text of `naturalLines` lines at scale 1 within
 * `maxLines`: a first guess by how far over it runs, never below the floor.
 */
export function firstFitScale(naturalLines: number, maxLines: number): number {
  if (naturalLines <= maxLines) return 1;
  return Math.max(MIN_FIT_SCALE, Math.floor((maxLines / naturalLines) * 100) / 100);
}

/** Marks the break a text takes only when it can't sit on one line. */
export const FIT_BREAK = "data-fit-break";

/** Whether text that took `naturalLines` lines on one line at full size needs its break. */
export function needsBreak(naturalLines: number): boolean {
  return naturalLines > 1;
}

/**
 * Holds an element's text to `maxLines`, shrinking every line together by
 * measurement as the phone's `FitLines` does. The element sizes its font and
 * line height from `--fit-scale`; `lineHeight` is its line height at scale 1.
 * A `<br data-fit-break>` inside it shows only when the text won't fit on one
 * line. Re-measures when `text` or the element's width changes.
 */
export function useFitLines<T extends HTMLElement>(
  text: string,
  maxLines: number,
  lineHeight: number,
) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Offset sizes, since the Home card scales the greeting as it scrolls.
    const lines = (scale: number) => Math.round(element.offsetHeight / (lineHeight * scale));
    const fit = () => {
      element.style.setProperty("--fit-scale", "1");
      const breaks = element.querySelectorAll<HTMLElement>(`[${FIT_BREAK}]`);
      if (breaks.length) {
        breaks.forEach((br) => (br.style.display = "none"));
        const shown = needsBreak(lines(1)) ? "" : "none";
        breaks.forEach((br) => (br.style.display = shown));
      }
      let scale = firstFitScale(lines(1), maxLines);
      element.style.setProperty("--fit-scale", String(scale));
      while (scale > MIN_FIT_SCALE && lines(scale) > maxLines) {
        scale = Math.max(MIN_FIT_SCALE, scale - STEP);
        element.style.setProperty("--fit-scale", String(scale));
      }
      // Shrinking that still can't hold the lines only makes the text small,
      // as at a high browser zoom on a phone: keep it full size and let it wrap.
      if (lines(scale) > maxLines) element.style.setProperty("--fit-scale", "1");
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    let width = element.offsetWidth;
    const observer = new ResizeObserver(() => {
      const next = element.offsetWidth;
      if (next === width) return;
      width = next;
      fit();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, maxLines, lineHeight]);
  return ref;
}
