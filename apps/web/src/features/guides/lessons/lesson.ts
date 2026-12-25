import { findTargets, type CoachStep } from "../coach-steps";

/** What on the page shows that a step was done, by `data-tour` name. */
export type StepDone =
  | { appears: string }
  /** Gone from the page, every one of them. */
  | { leaves: string[] }
  /** Reads differently from when the step opened. */
  | { changes: string };

export type StepWords = Partial<Pick<LessonStep, "title" | "body" | "act">>;

export interface LessonStep extends CoachStep {
  part: string;
  /** What to do, on a line of its own. Every step the person does has one. */
  act?: string;
  /** Something to do, and how it shows. Without it the step is only read. */
  done?: StepDone;
  /** Something to fill in instead, and Next opens once `ready` can be used. Help types `values`, by selector. */
  fills?: { values: Record<string, string>; ready: string };
  /** Something they can try or leave: Next is open all along. */
  isOptional?: boolean;
  /** What is used, as a selector, when it isn't the target itself. The first of several the page has. */
  press?: string | string[];
  /** What help does, when it takes more than one press. */
  show?: () => void;
  /** Right-clicked instead of pressed. */
  pressAs?: "contextmenu";
  /** Words for what the page turned out to hold, read as the step opens. */
  words?: () => StepWords;
  /** Closes what the step before opened, so Back can go there. */
  undo?: string;
}

export interface Lesson {
  steps: LessonStep[];
  recap: { title: string; lines: [string, string] };
}

const setValue = Object.getOwnPropertyDescriptor(
  typeof HTMLInputElement === "undefined" ? {} : HTMLInputElement.prototype,
  "value",
)?.set;

/** The foot of the day panel, which holds a button: its strip, and when the day was published. */
export const panelFoot = (button: string): CoachStep["finds"] => ({
  mark: `[data-tour~="${button}"]`,
  within: ".dg-footer-bar",
  joined: "[data-joins-actions]",
});

/** What a step has the person use. */
export function findUsed(step: LessonStep): HTMLElement | null {
  const targets = findTargets(step);
  const used = Object.keys(step.fills?.values ?? {})[0] ?? step.press;
  if (!used) return targets[0] ?? null;
  for (const selector of [used].flat()) {
    // What the ring holds comes first, so nothing outside it is used.
    const held = targets.flatMap((target) => target.querySelector<HTMLElement>(selector) ?? []);
    const found = held[0] ?? document.querySelector<HTMLElement>(selector);
    if (found) return found;
  }
  return null;
}

/** Does a step for the person: types or presses what they would. */
export function pressFor(step: LessonStep) {
  if (step.show) {
    step.show();
    return;
  }
  if (step.fills) {
    for (const [selector, value] of Object.entries(step.fills.values)) {
      const input = document.querySelector<HTMLInputElement>(selector);
      if (!input) continue;
      // Through the element's own setter, so React sees it as typed.
      setValue?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  const used = findUsed(step);
  if (step.pressAs) {
    used?.dispatchEvent(new MouseEvent(step.pressAs, { bubbles: true, cancelable: true }));
    return;
  }
  used?.click();
}

const elementOf = (target: string) =>
  findTargets({ id: target, target, side: "bottom", title: "", body: "" })[0] ?? null;

export const readTarget = (target: string) => elementOf(target)?.textContent ?? null;

/** Names a button by its own label, for one whose label depends on what it does. */
export const clickNamed = (target: string): string => {
  const label = readTarget(target)?.trim();
  return label ? `Click ${label}.` : "Click this button.";
};

/** A button that explains why it's off stays focusable, so it is off by its aria-disabled alone. */
export const canUse = (target: string) => {
  const element = elementOf(target);
  return element !== null && !element.matches(':disabled, [aria-disabled="true"]');
};

/** `before` is what a `changes` target read when the step opened. */
export function isStepDone(done: StepDone, before: string | null): boolean {
  if ("appears" in done) return elementOf(done.appears) !== null;
  if ("leaves" in done) return done.leaves.every((target) => elementOf(target) === null);
  const now = readTarget(done.changes);
  return now !== null && now !== before;
}

/** "1 of 4 · Find the gaps" */
export function partCount(steps: LessonStep[], step: LessonStep): string {
  const parts = [...new Set(steps.map(({ part }) => part))];
  return `${parts.indexOf(step.part) + 1} of ${parts.length} · ${step.part}`;
}
