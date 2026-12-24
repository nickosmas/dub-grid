import { findTargets, type CoachStep } from "../coach-steps";

/** What on the page shows that a step was done, by `data-tour` name. */
export type StepDone =
  | { appears: string }
  /** Gone from the page, every one of them. */
  | { leaves: string[] }
  /** Reads differently from when the step opened. */
  | { changes: string };

export interface LessonStep extends CoachStep {
  part: string;
  /** Something to do, and how it shows. Without it the step is only read. */
  done?: StepDone;
  /** Something to type instead. Show me types `values`, by selector, and Next opens once `ready` can be used. */
  fills?: { values: Record<string, string>; ready: string };
  /** What Show me presses, as a selector, when it isn't the target itself. */
  press?: string;
  /** What Show me does, when it takes more than one press. */
  show?: () => void;
  /** Show me right-clicks what it points at instead of pressing it. */
  pressAs?: "contextmenu";
  /** Words for what the page turned out to hold, read as the step opens. */
  words?: () => Pick<CoachStep, "title" | "body">;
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
  const targets = findTargets(step);
  if (step.pressAs) {
    targets[0]?.dispatchEvent(new MouseEvent(step.pressAs, { bubbles: true, cancelable: true }));
    return;
  }
  const { press } = step;
  if (!press) {
    targets[0]?.click();
    return;
  }
  // What the ring holds comes first, so Show me never answers from outside it.
  const held = targets.flatMap((target) => target.querySelector<HTMLElement>(press) ?? []);
  (held[0] ?? document.querySelector<HTMLElement>(press))?.click();
}

const elementOf = (target: string) =>
  findTargets({ id: target, target, side: "bottom", title: "", body: "" })[0] ?? null;

export const readTarget = (target: string) => elementOf(target)?.textContent ?? null;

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
