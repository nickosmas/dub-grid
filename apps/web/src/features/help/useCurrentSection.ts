import { useEffect, useState, type RefObject } from "react";
import type { HelpPageContent } from "./types";

/** How far below the top of the page a heading still counts as being read. */
const READING_LINE = 96;

/**
 * The heading the reader is under: the last one above a line near the top. Over
 * the last screenful that line slides down to the bottom, so the sections that
 * can never reach the top get their turn too.
 */
export function sectionAt(
  headings: readonly { id: string; top: number }[],
  { scrolled, height, whole }: { scrolled: number; height: number; whole: number },
): string | null {
  const left = Math.max(0, whole - height - scrolled);
  const slide = whole > height ? Math.max(0, 1 - left / Math.min(height, whole - height)) : 0;
  const line = scrolled + READING_LINE + slide * (height - READING_LINE);
  return (headings.findLast(({ top }) => top <= line) ?? headings[0])?.id ?? null;
}

/** Follows the page as it scrolls. A section just chosen stays current until then. */
export function useCurrentSection(
  scrollerRef: RefObject<HTMLElement | null>,
  page: HelpPageContent | undefined,
  chosen: { id: string } | null,
): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !page) return;
    const ids = page.blocks.flatMap((block) =>
      block.type === "section" || block.type === "subsection" ? [block.id] : [],
    );
    let asked = ids.find((id) => id === (chosen?.id ?? window.location.hash.slice(1)));
    const landed = scroller.scrollTop;
    const follow = () => {
      if (Math.abs(scroller.scrollTop - landed) > 2) asked = undefined;
      const from = scroller.getBoundingClientRect().top - scroller.scrollTop;
      const headings = ids.flatMap((id) => {
        const heading = document.getElementById(id);
        return heading ? [{ id, top: heading.getBoundingClientRect().top - from }] : [];
      });
      setCurrent(
        asked ??
          sectionAt(headings, {
            scrolled: scroller.scrollTop,
            height: scroller.clientHeight,
            whole: scroller.scrollHeight,
          }),
      );
    };
    follow();
    scroller.addEventListener("scroll", follow, { passive: true });
    return () => scroller.removeEventListener("scroll", follow);
  }, [scrollerRef, page, chosen]);
  return current;
}
