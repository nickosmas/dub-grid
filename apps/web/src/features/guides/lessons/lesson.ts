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
  /** What Show me presses, as a selector, when it isn't the target itself. */
  press?: string;
  /** Words for what the page turned out to hold, read as the step opens. */
  words?: () => Pick<CoachStep, "title" | "body">;
  /** Closes what the step before opened, so Back can go there. */
  undo?: string;
}

export interface Lesson {
  steps: LessonStep[];
  recap: { title: string; lines: [string, string] };
}

/** Does a step for the person: presses what they would. */
export function pressFor(step: LessonStep) {
  const targets = findTargets(step);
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
