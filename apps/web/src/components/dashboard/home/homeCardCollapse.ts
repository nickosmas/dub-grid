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
  /** The figures' numerals at rest: 48 beside team coverage, 60 alone. */
  figureFont: number;
  /** Figures under a label (a manager's pair) need a taller small form. */
  figuresLabeled: boolean;
}

/** The top of the card at one moment of the scroll. Heights include the space above. */
export interface HomeCardTop {
  pad: number;
  date: number;
  dateFade: number;
  greeting: number;
  greetingScale: number;
  nameBelow: number;
  nameBeside: number;
  switchGap: number;
  switchHeight: number;
  period: number;
  periodFade: number;
  figures: number;
  figuresFade: number;
  figureScale: number;
  captionFade: number;
  rule: number;
}

const FADES = [
  "dateFade",
  "nameBelow",
  "nameBeside",
  "periodFade",
  "figuresFade",
  "captionFade",
] as const satisfies ReadonlyArray<keyof HomeCardTop>;
type Fade = (typeof FADES)[number];

const SCALES: ReadonlyArray<keyof HomeCardTop> = ["greetingScale", "figureScale"];

export function isHomeCardFade(key: string): key is Fade {
  return (FADES as readonly string[]).includes(key);
}

export function homeCardUnit(key: keyof HomeCardTop): "px" | "" {
  return isHomeCardFade(key) || SCALES.includes(key) ? "" : "px";
}

export interface HomeCardStep {
  /** How far the card is scrolled when the top reaches this form. */
  at: number;
  top: HomeCardTop;
}

const LINE_HEIGHT = 38 / 32;
const SMALLEST_GREETING = 13;

function heightOf(top: HomeCardTop): number {
  return (
    top.pad +
    top.date +
    top.greeting +
    top.switchGap +
    top.switchHeight +
    top.period +
    top.figures +
    top.rule
  );
}

/**
 * The forms the top passes through: whole, small, faded, then only the greeting
 * and the view switch. Each is reached after scrolling exactly as far as the
 * top has shrunk, so the days stay under it and move with the pointer.
 */
export function homeCardSteps(rest: HomeCardRest): HomeCardStep[] {
  const oneLineLimit =
    rest.nameBelow && rest.oneLineWidth > 0
      ? (rest.roomWidth / rest.oneLineWidth) * rest.greetingFont
      : Infinity;
  const greetingAt = (font: number, oneLine: boolean) => {
    const limit = oneLine ? Math.max(SMALLEST_GREETING, oneLineLimit) : Infinity;
    const size = Math.min(font, rest.greetingFont, limit);
    return size / rest.greetingFont;
  };
  const lineAt = (scale: number) => Math.ceil(rest.greetingFont * scale * LINE_HEIGHT);
  const switchAt = (gap: number, height: number) =>
    rest.hasSwitch ? { switchGap: gap, switchHeight: height } : { switchGap: 0, switchHeight: 0 };

  const whole: HomeCardTop = {
    pad: 24,
    date: rest.date,
    dateFade: 1,
    greeting: rest.greeting,
    greetingScale: 1,
    nameBelow: 1,
    nameBeside: 0,
    ...switchAt(16, 36),
    period: 50,
    periodFade: 1,
    figures: rest.figures,
    figuresFade: 1,
    figureScale: 1,
    captionFade: 1,
    rule: 21,
  };
  const smallScale = greetingAt(26, false);
  const small: HomeCardTop = {
    ...whole,
    pad: 20,
    date: 0,
    dateFade: 0,
    greeting: rest.greeting * smallScale,
    greetingScale: smallScale,
    ...switchAt(12, 34),
    period: 44,
    figures: Math.min(rest.figures, rest.figuresLabeled ? 72 : 50),
    figureScale: 30 / rest.figureFont,
    captionFade: 0,
    rule: 17,
  };
  const fadedScale = greetingAt(23, rest.nameBelow);
  const names = rest.nameBelow ? { nameBelow: 0, nameBeside: 1 } : {};
  const faded: HomeCardTop = {
    ...small,
    ...names,
    pad: 18,
    greeting: rest.nameBelow ? lineAt(fadedScale) + 18 : rest.greeting * fadedScale,
    greetingScale: fadedScale,
    ...switchAt(11, 33),
    period: 20,
    periodFade: 0,
    figures: 22,
    figuresFade: 0,
    rule: 15,
  };
  const lastScale = greetingAt(20, rest.nameBelow);
  const last: HomeCardTop = {
    ...faded,
    pad: 16,
    greeting: rest.nameBelow ? lineAt(lastScale) + 4 : rest.greeting * lastScale,
    greetingScale: lastScale,
    ...switchAt(10, 32),
    period: 0,
    figures: 0,
    rule: 13,
  };

  const full = heightOf(whole);
  return [whole, small, faded, last].map((top) => ({ at: full - heightOf(top), top }));
}

/** The top of the card at `scrollTop`, and how much shorter it is than whole. */
export function homeCardAt(
  steps: readonly HomeCardStep[],
  scrollTop: number,
): { top: HomeCardTop; shrunk: number } {
  const end = steps[steps.length - 1];
  const shrunk = Math.min(Math.max(0, scrollTop), end.at);
  let index = 0;
  while (index < steps.length - 2 && shrunk > steps[index + 1].at) index += 1;
  const from = steps[index];
  const to = steps[index + 1];
  const part = to.at > from.at ? (shrunk - from.at) / (to.at - from.at) : 0;
  const top = { ...from.top };
  for (const key of Object.keys(top) as Array<keyof HomeCardTop>) {
    const change = to.top[key] - from.top[key];
    // Words are gone before the room for them closes, and come back only after.
    const eased = !isHomeCardFade(key)
      ? part
      : change < 0
        ? Math.min(1, part * 1.6)
        : Math.max(0, part * 2 - 1);
    top[key] = from.top[key] + change * eased;
  }
  return { top, shrunk };
}

/**
 * Room to add under the days so a scroll never stops between two forms, with
 * the figures half faded. `overflow` is how far the card scrolls without it.
 */
export function homeCardFiller(steps: readonly HomeCardStep[], overflow: number): number {
  if (overflow <= 0) return 0;
  const reached = steps.find((step) => step.at >= overflow);
  return reached ? reached.at - overflow : 0;
}

const EDGE = 12;

/** The nearest scroll position that shows a whole row, given in the card's own coordinates. */
export function homeCardScrollFor(input: {
  steps: readonly HomeCardStep[];
  rowTop: number;
  rowBottom: number;
  scrollTop: number;
  viewHeight: number;
}): number {
  const { steps, rowTop, rowBottom, scrollTop, viewHeight } = input;
  const end = steps[steps.length - 1];
  if (rowBottom > scrollTop + viewHeight) return rowBottom + EDGE - viewHeight;
  // Days pass under the top only once it has finished shrinking.
  if (scrollTop > end.at && rowTop < scrollTop + heightOf(end.top)) {
    return Math.max(end.at, rowTop - heightOf(end.top) - EDGE);
  }
  return scrollTop;
}
