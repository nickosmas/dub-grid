/** What the top of the Home card measures before anything is scrolled, in px. */
export interface HomeCardRest {
  date: number;
  greeting: number;
  /** The greeting's font size at rest, after its own two-line fit. */
  greetingFont: number;
  /** The name sits on its own second line, so it moves up beside the greeting. */
  nameBelow: boolean;
  /** The greeting and name on one line at the rest font size. */
  oneLineWidth: number;
  /** The width that line has. */
  roomWidth: number;
  hasSwitch: boolean;
  figures: number;
}

/** Heights in px that together make the top. Each includes the space above it. */
interface HomeCardHeights {
  pad: number;
  date: number;
  greeting: number;
  switchGap: number;
  switchHeight: number;
  period: number;
  figures: number;
  rule: number;
}

/** The top of the card at one moment of the scroll. */
export interface HomeCardTop extends HomeCardHeights {
  greetingScale: number;
  dateScale: number;
  periodScale: number;
  figuresScale: number;
  dateFade: number;
  periodFade: number;
  figuresFade: number;
  captionFade: number;
  nameBelow: number;
  nameBeside: number;
}

/** The top whole, the top at its smallest, and the scroll between them. */
export interface HomeCardCollapse {
  whole: HomeCardHeights;
  last: HomeCardHeights;
  lastGreetingScale: number;
  nameMoves: boolean;
  end: number;
}

export function isHomeCardFade(key: string): boolean {
  return key.endsWith("Fade") || key.startsWith("name");
}

export function homeCardUnit(key: string): "px" | "" {
  return isHomeCardFade(key) || key.endsWith("Scale") ? "" : "px";
}

export const HOME_CARD_PERIOD = 50;
const GREETING_PAD = 4;
const GREETING_LINE = 38 / 32;
const LAST_GREETING_FONT = 20;
const SMALLEST_GREETING_FONT = 13;

const heightOf = (top: HomeCardHeights) =>
  top.pad +
  top.date +
  top.greeting +
  top.switchGap +
  top.switchHeight +
  top.period +
  top.figures +
  top.rule;

export function homeCardCollapse(rest: HomeCardRest): HomeCardCollapse {
  const oneLineFont = rest.nameBelow
    ? Math.max(SMALLEST_GREETING_FONT, (rest.roomWidth / rest.oneLineWidth) * rest.greetingFont)
    : Infinity;
  const lastGreetingScale =
    Math.min(LAST_GREETING_FONT, oneLineFont, rest.greetingFont) / rest.greetingFont;
  const lastLines = rest.nameBelow
    ? rest.greetingFont * GREETING_LINE
    : rest.greeting - GREETING_PAD;
  const whole: HomeCardHeights = {
    pad: 24,
    date: rest.date,
    greeting: rest.greeting,
    switchGap: rest.hasSwitch ? 16 : 0,
    switchHeight: rest.hasSwitch ? 36 : 0,
    period: HOME_CARD_PERIOD,
    figures: rest.figures,
    rule: 21,
  };
  const last: HomeCardHeights = {
    pad: 16,
    date: 0,
    greeting: GREETING_PAD + lastLines * lastGreetingScale,
    switchGap: rest.hasSwitch ? 10 : 0,
    switchHeight: rest.hasSwitch ? 32 : 0,
    period: 0,
    figures: 0,
    rule: 13,
  };
  return {
    whole,
    last,
    lastGreetingScale,
    nameMoves: rest.nameBelow,
    end: heightOf(whole) - heightOf(last),
  };
}

/** 0 at `from`, 1 at `to`, easing in and out between them. */
function ramp(value: number, from: number, to: number): number {
  const part = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return part * part * (3 - 2 * part);
}

/**
 * The top of the card at `scrollTop`, and how much shorter it is than whole.
 * Every part closes at one steady pace, by exactly what is scrolled, so the
 * days stay under the top. What leaves is scaled to the room it still has, so
 * it is always whole, and has faded out before that room closes.
 */
export function homeCardAt(
  collapse: HomeCardCollapse,
  scrollTop: number,
): { top: HomeCardTop; shrunk: number } {
  const { whole, last, lastGreetingScale, nameMoves, end } = collapse;
  const shrunk = Math.min(Math.max(0, scrollTop), end);
  const part = shrunk / end;
  const between = (from: number, to: number) => from + (to - from) * part;
  const left = 1 - part;
  const fade = ramp(left, 0.12, 0.7);
  return {
    shrunk,
    top: {
      pad: between(whole.pad, last.pad),
      date: between(whole.date, last.date),
      greeting: between(whole.greeting, last.greeting),
      switchGap: between(whole.switchGap, last.switchGap),
      switchHeight: between(whole.switchHeight, last.switchHeight),
      period: between(whole.period, last.period),
      figures: between(whole.figures, last.figures),
      rule: between(whole.rule, last.rule),
      greetingScale: between(1, lastGreetingScale),
      dateScale: left,
      periodScale: left,
      figuresScale: left,
      dateFade: fade,
      periodFade: fade,
      figuresFade: fade,
      captionFade: ramp(left, 0.35, 0.9),
      // The second line is gone before the switch reaches it.
      nameBelow: nameMoves ? 1 - ramp(part, 0, 0.3) : 1,
      nameBeside: nameMoves ? ramp(part, 0.3, 0.6) : 0,
    },
  };
}

/** Past this much of the collapse, what is leaving is too faint to rest on. */
const FAINT_FROM = 0.4;

const isFaint = ({ end }: HomeCardCollapse, scrollTop: number) =>
  scrollTop > end * FAINT_FROM && scrollTop < end;

/**
 * Room to add under the days so a scroll never ends with the figures half
 * faded. `overflow` is how far the card scrolls without it.
 */
export function homeCardFiller(collapse: HomeCardCollapse, overflow: number): number {
  return isFaint(collapse, overflow) ? collapse.end - overflow : 0;
}

const EDGE = 12;

/** The nearest scroll position that shows a whole row, given in the card's own coordinates. */
export function homeCardScrollFor(input: {
  collapse: HomeCardCollapse;
  rowTop: number;
  rowBottom: number;
  scrollTop: number;
  viewHeight: number;
}): number {
  const { collapse, rowTop, rowBottom, scrollTop, viewHeight } = input;
  const { end } = collapse;
  if (rowBottom > scrollTop + viewHeight) {
    const next = rowBottom + EDGE - viewHeight;
    return isFaint(collapse, next) ? end : next;
  }
  // Days pass under the top only once it has finished shrinking.
  const lastHeight = heightOf(collapse.last);
  if (scrollTop > end && rowTop < scrollTop + lastHeight) {
    return Math.max(end, rowTop - lastHeight - EDGE);
  }
  return scrollTop;
}
