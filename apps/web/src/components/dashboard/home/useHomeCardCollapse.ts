import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import {
  homeCardAt,
  homeCardFiller,
  homeCardScrollFor,
  homeCardSteps,
  homeCardUnit,
  isHomeCardFade,
  type HomeCardStep,
  type HomeCardTop,
} from "./homeCardCollapse";
import { FIT_BREAK } from "./useFitLines";

const cssName = (key: string) =>
  `--home-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** A height, size or opacity the scroll sets; `rest` is what it is unscrolled. */
export function homeCardVar(key: keyof HomeCardTop | "shrunk", rest: string): string {
  return `var(${cssName(key)}, ${rest})`;
}

const part = (scroller: HTMLElement, name: string) =>
  scroller.querySelector<HTMLElement>(`[data-home-part="${name}"]`);

function measure(scroller: HTMLElement): HomeCardStep[] | null {
  const date = part(scroller, "date");
  const greeting = part(scroller, "greeting");
  const figures = part(scroller, "figures");
  const heading = greeting?.querySelector("h1");
  const figure = figures?.querySelector<HTMLElement>("[data-home-figure]");
  if (!date || !greeting || !figures || !heading || !figure || !scroller.clientHeight) return null;

  const lineBreak = heading.querySelector<HTMLElement>(`[${FIT_BREAK}]`);
  const name = heading.querySelector<HTMLElement>("[data-home-name]");
  const greetingFont = parseFloat(getComputedStyle(heading).fontSize);
  const lineHeight = parseFloat(getComputedStyle(heading).lineHeight);
  const lines = Math.round(heading.getBoundingClientRect().height / lineHeight);
  const words = document.createRange();
  if (heading.firstChild) words.selectNode(heading.firstChild);
  return homeCardSteps({
    date: date.getBoundingClientRect().height,
    greeting: greeting.getBoundingClientRect().height,
    greetingFont,
    nameBelow: Boolean(name && lineBreak && lineBreak.style.display !== "none" && lines === 2),
    oneLineWidth:
      words.getBoundingClientRect().width +
      greetingFont * 0.25 +
      (name?.getBoundingClientRect().width ?? 0),
    roomWidth: heading.getBoundingClientRect().width,
    hasSwitch: part(scroller, "switch") != null,
    figures: figures.getBoundingClientRect().height,
    figureFont: parseFloat(getComputedStyle(figure).fontSize),
    figuresLabeled: figures.dataset.labeled === "true",
  });
}

/**
 * Shrinks the top of the Home card as its days scroll, down to the greeting and
 * the view switch. Call it after `useFitLines`: what is on the card can change
 * while it is scrolled, so each render puts the top back whole, lets the
 * greeting fit itself, then measures and shrinks it again before it paints.
 */
export function useHomeCardCollapse() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const steps = useRef<HomeCardStep[] | null>(null);
  const position = useRef(0);

  const paint = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !steps.current) return;
    const scrollTop = Math.max(0, scroller.scrollTop);
    const { top, shrunk } = homeCardAt(steps.current, scrollTop);
    for (const key of Object.keys(top) as Array<keyof HomeCardTop>) {
      scroller.style.setProperty(cssName(key), `${top[key]}${homeCardUnit(key)}`);
      if (!isHomeCardFade(key)) continue;
      scroller.querySelectorAll<HTMLElement>(`[data-home-fade="${key}"]`).forEach((element) => {
        // What can't be seen can't be tabbed to or read out either.
        element.style.visibility = top[key] < 0.02 ? "hidden" : "";
      });
    }
    scroller.style.setProperty(cssName("shrunk"), `${shrunk}px`);
    const days = part(scroller, "days");
    if (!days) return;
    const mask =
      scrollTop > shrunk
        ? `linear-gradient(to bottom, transparent ${scrollTop - 4}px, black ${scrollTop + Math.min(10, scrollTop - shrunk)}px)`
        : "";
    days.style.setProperty("mask-image", mask);
    days.style.setProperty("-webkit-mask-image", mask);
  }, []);

  const reset = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    position.current = scroller.scrollTop;
    for (const name of Array.from(scroller.style)) {
      if (name.startsWith("--home-")) scroller.style.removeProperty(name);
    }
  }, []);

  const settle = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    steps.current = measure(scroller);
    if (!steps.current) return;
    const content = scroller.firstElementChild as HTMLElement;
    const filler = homeCardFiller(steps.current, content.offsetHeight - scroller.clientHeight);
    scroller.style.paddingBottom = filler ? `${filler}px` : "";
    if (scroller.scrollTop !== position.current) scroller.scrollTop = position.current;
    paint();
  }, [paint]);

  useLayoutEffect(() => {
    settle();
    return reset;
  });

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    let live = true;
    const again = () => {
      if (!live) return;
      reset();
      settle();
    };
    void document.fonts?.ready.then(again);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    observer?.observe(scroller);
    return () => {
      live = false;
      observer?.disconnect();
    };
  }, [reset, settle]);

  /** Scrolls no further than it takes to show a row whole. */
  const show = useCallback(
    (row: HTMLElement | null | undefined) => {
      const scroller = scrollerRef.current;
      if (!scroller || !steps.current || !row) return;
      const box = row.getBoundingClientRect();
      const offset = scroller.scrollTop - scroller.getBoundingClientRect().top;
      scroller.scrollTop = homeCardScrollFor({
        steps: steps.current,
        rowTop: box.top + offset,
        rowBottom: box.bottom + offset,
        scrollTop: scroller.scrollTop,
        viewHeight: scroller.clientHeight,
      });
      paint();
    },
    [paint],
  );

  const toTop = useCallback(() => {
    if (!scrollerRef.current) return;
    scrollerRef.current.scrollTop = 0;
    paint();
  }, [paint]);

  return { scrollerRef, onScroll: paint, show, toTop };
}
