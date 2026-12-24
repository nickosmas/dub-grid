import type { SectionId } from "@/components/settings/nav-config";
import type { StepPictureId } from "./GuidePictures";
import type { MarkCard } from "./marks-tour";
import type { ScheduleView } from "./views-tour";

/** What a page can show for a step: a view of the Schedule, the People list or its Add window, or a tab of Profile. */
export type PageView =
  | ScheduleView
  | "people"
  | "add-staff"
  | "profile-account"
  | "profile-schedule"
  | "profile-alerts"
  | `settings-${SectionId}`;

export interface CoachStep {
  id: string;
  /** The `data-tour` name of what the step points at. */
  target: string;
  /** Points at the first few elements with that name together. */
  maxTargets?: number;
  side: "top" | "bottom" | "left" | "right";
  title: string;
  body: string;
  /** What the step is about, drawn at the top of its card. Left out on a phone. */
  picture?: StepPictureId;
  /** Marks to draw at the top of its card, on a phone too. */
  marks?: MarkCard;
  /** Points at the first of these instead, by selector, or at what holds it, when there is one. */
  finds?: { mark: string; within?: string };
  /** The page changes to this as the step opens. */
  view?: PageView;
  /** Shown even when the page has nothing for it to point at. */
  isAlwaysShown?: boolean;
}

export interface TargetRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const VIEWPORT_MARGIN = 8;
const SCROLL_GAP = 12;
/** What a card without a picture takes, with the space around it. */
const CARD_WIDTH = 390;
export const CARD_HEIGHT = 250;
/** The least of a table that is worth showing above a card. */
const STRIP_HEIGHT = 80;
/** Room a card needs above or below what it points at. */
const CARD_ROOM = 370;

const gridOf = (element: HTMLElement) => element.closest<HTMLElement>('[role="grid"]');

function isDrawn(element: HTMLElement): boolean {
  const { width, height } = element.getBoundingClientRect();
  return width > 0 && height > 0 && !element.closest("[data-coach-card]");
}

/**
 * The elements a step points at that are drawn on the page. For several, the
 * neighbors in one table with the most to show, so words about shifts never
 * sit beside blank rows.
 */
export function findTargets(step: CoachStep): HTMLElement[] {
  if (step.finds) {
    const { mark, within } = step.finds;
    const found = [...document.querySelectorAll<HTMLElement>(mark)].find(isDrawn);
    if (found) return [(within && found.closest<HTMLElement>(within)) || found];
  }
  const drawn = [...document.querySelectorAll<HTMLElement>(`[data-tour~="${step.target}"]`)].filter(
    isDrawn,
  );
  const count = step.maxTargets ?? 1;
  const isFilled = (element: HTMLElement) => element.hasAttribute("data-tour-filled");
  const lead = drawn.find(isFilled) ?? drawn[0];
  if (!lead || count === 1) return drawn.slice(0, 1);

  const rows = drawn.filter((element) => gridOf(element) === gridOf(lead));
  let best = rows.slice(0, count);
  let bestFilled = 0;
  // Starting on a filled row, since a phone may have room for only the first.
  for (const [start, row] of rows.entries()) {
    if (!isFilled(row)) continue;
    const neighbors = rows.slice(start, start + count);
    const filled = neighbors.filter(isFilled).length;
    if (filled > bestFilled) [best, bestFilled] = [neighbors, filled];
  }
  return best;
}

/** Where the page starts to show, under the banners and header that stay pinned over it. */
function appTop(element: HTMLElement): number {
  const top = document.querySelector<HTMLElement>("[data-app-top]");
  const isOverPage = element.closest('[role="dialog"]') !== null;
  return !top || top.contains(element) || isOverPage ? 0 : top.getBoundingClientRect().bottom;
}

/** Where an element can show, under the app's header or its own table's pinned headings. */
function pinnedBottom(element: HTMLElement): number {
  const headings = gridOf(element)?.querySelector<HTMLElement>(".dg-grid-sticky-group");
  if (!headings || headings.contains(element)) return appTop(element);
  const top = Number.parseFloat(getComputedStyle(headings).top) || 0;
  return top + headings.getBoundingClientRect().height;
}

function union(targets: HTMLElement[]) {
  const boxes = targets.map((element) => element.getBoundingClientRect());
  return {
    left: Math.min(...boxes.map((box) => box.left)),
    right: Math.max(...boxes.map((box) => box.right)),
    top: Math.min(...boxes.map((box) => box.top)),
    bottom: Math.max(...boxes.map((box) => box.bottom)),
  };
}

/** The part of a step's targets that shows, above `floor` and clear of pinned headings. */
export function measureTargets(
  targets: HTMLElement[],
  floor = window.innerHeight,
): TargetRect | null {
  const [first] = targets;
  if (!first) return null;
  const box = union(targets);
  const frame = gridOf(first)?.getBoundingClientRect();
  const left = Math.max(box.left, frame?.left ?? 0, VIEWPORT_MARGIN);
  const right = Math.min(box.right, frame?.right ?? Infinity, window.innerWidth - VIEWPORT_MARGIN);
  const top = Math.max(box.top, pinnedBottom(first), VIEWPORT_MARGIN);
  const hasRoomBeside = left > CARD_WIDTH || window.innerWidth - right > CARD_WIDTH;
  const hasRoomElsewhere = floor < window.innerHeight || hasRoomBeside || top > CARD_HEIGHT;
  // Of something too big to leave the card room, only the top is pointed at.
  const lowest = floor - (hasRoomElsewhere ? VIEWPORT_MARGIN : CARD_HEIGHT);
  const bottom = Math.min(box.bottom, lowest);
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}

/** Where a row's days start to show, beside the names that stay pinned over them. */
function pinnedRight(element: HTMLElement, frame: DOMRect): number {
  const name = element.closest('[role="row"]')?.querySelector<HTMLElement>('[role="rowheader"]');
  if (!name || name.contains(element)) return frame.left;
  return name.getBoundingClientRect().right;
}

const scrollsSideways = (element: HTMLElement) =>
  element.scrollWidth > element.clientWidth + 1 &&
  /auto|scroll/.test(getComputedStyle(element).overflowX);

/** How far to scroll a table sideways to show a day it cuts off. */
function sidewaysBy(targets: HTMLElement[]): { scroller: HTMLElement; by: number } | null {
  let scroller = targets[0]?.parentElement ?? null;
  while (scroller && !scrollsSideways(scroller)) scroller = scroller.parentElement;
  if (!scroller) return null;
  const box = union(targets);
  const frame = scroller.getBoundingClientRect();
  const start = pinnedRight(targets[0]!, frame);
  if (box.right - box.left > frame.right - start) return null;
  if (box.right > frame.right) return { scroller, by: box.right - frame.right + SCROLL_GAP };
  if (box.left < start) return { scroller, by: box.left - start - SCROLL_GAP };
  return null;
}

/**
 * A phone's card, at the foot of the screen, would cover this for good: it is
 * held there itself, or it scrolls in a strip no taller than the card.
 */
export function sitsUnderCard(targets: HTMLElement[]): boolean {
  const [first] = targets;
  if (!first) return false;
  if (isPinned(first)) return union(targets).top > window.innerHeight / 2;
  return pinnedBottom(first) > window.innerHeight - CARD_HEIGHT - STRIP_HEIGHT;
}

/** Part of what a step points at is outside the page, under the card or cut off by its table. */
export function isCutOff(targets: HTMLElement[], floor: number): boolean {
  const [first] = targets;
  if (!first || isPinned(first)) return false;
  const box = union(targets);
  return box.top < pinnedBottom(first) || box.bottom > floor || sidewaysBy(targets) !== null;
}

/** What scrolls to show an element: a part of the page with its own scrolling, or null for the page. */
function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (
    let node = element.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const isScrolling = /auto|scroll/.test(getComputedStyle(node).overflowY);
    if (isScrolling && node.scrollHeight > node.clientHeight + 1) return node;
  }
  return null;
}

/** Scrolls the page only when the targets, or room for the card, aren't in view. */
export function bringIntoView(targets: HTMLElement[], floor = window.innerHeight) {
  const [first] = targets;
  if (!first || isPinned(first)) return;
  const sideways = sidewaysBy(targets);
  sideways?.scroller.scrollBy({ left: sideways.by });
  const box = union(targets);
  const ceiling = Math.max(pinnedBottom(first), VIEWPORT_MARGIN);
  const hasCardRoom =
    floor < window.innerHeight || box.top >= CARD_ROOM || floor - box.bottom >= CARD_ROOM;
  if (box.top >= ceiling && box.bottom <= floor && hasCardRoom) return;
  const scroller = scrollerOf(first);
  const start = Math.max(ceiling, scroller?.getBoundingClientRect().top ?? 0);
  (scroller ?? window).scrollBy({
    top: box.top - start - SCROLL_GAP,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

/** Scrolling to something in a bar that stays on screen would move the page for nothing. */
function isPinned(element: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const { position } = getComputedStyle(node);
    if (position === "sticky" || position === "fixed") return true;
  }
  return false;
}
