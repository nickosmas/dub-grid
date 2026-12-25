import type { CoachStep } from "./coach-steps";
import type { ScheduleTourFacts } from "./schedule-tour";

export type MarkSetId =
  | "absences"
  | "requests"
  | "notes"
  | "extras"
  | "drafts"
  | "changes"
  | "publishing"
  | "people"
  | "past"
  | "counts";

/** The marks a card draws, for who is reading it. */
export interface MarkCard {
  set: MarkSetId;
  canEdit: boolean;
  hasAreas: boolean;
}

export interface MarksTourFacts extends Pick<ScheduleTourFacts, "view" | "canEditShifts"> {
  /** The organization has schedule notes to put on a shift. */
  hasNotes: boolean;
  /** Shifts can be worked in more than one area. */
  hasAreas: boolean;
}

const CELL = '[role="gridcell"]';

const step = (
  id: MarkSetId,
  finds: CoachStep["finds"],
  title: string,
  body: string,
): Omit<CoachStep, "marks"> & { id: MarkSetId } => ({
  id,
  target: "",
  side: "bottom",
  finds,
  isAlwaysShown: true,
  title,
  body,
});

/**
 * Every mark the Schedule can carry, for the person looking at it. Each step
 * points at one that is on the page, and shows what it looks like either way.
 */
export function marksTourSteps({
  view,
  canEditShifts,
  hasNotes,
  hasAreas,
}: MarksTourFacts): CoachStep[] {
  const isGrid = view === "week" || view === "twoWeeks";
  const steps = [
    step(
      "absences",
      { mark: ".dg-absence-run, [data-absence-pill]" },
      "Stripes show an absence",
      "The number shows how many days in a row. Next to a shift, it means the person misses part of that shift.",
    ),
    step(
      "requests",
      { mark: "[data-request-fold], [data-request-would-get]", within: CELL },
      "A folded corner shows a request",
      `When someone asks to change a shift, its corner stays folded until the request is answered. Gray means it’s waiting for a teammate. Amber means it’s waiting for ${canEditShifts ? "a manager" : "approval"}. A dashed outline is a shift someone has asked for.`,
    ),
    hasNotes &&
      step(
        "notes",
        { mark: "[data-note-dots]", within: CELL },
        "Dots show schedule notes",
        canEditShifts
          ? "Schedule notes are labels your organization puts on a shift. Each color is a different note. Hover over the shift to read it. A hollow dot means the note isn’t published yet."
          : "Schedule notes are labels your organization puts on a shift. Each color is a different note. Hover over the shift to read it.",
      ),
    step(
      "extras",
      { mark: "[data-area-wing], [data-mentored-badge]", within: CELL },
      "Learn the other marks",
      hasAreas
        ? "M means the shift is mentored. +1 means it ends the next day. Letters on the side mean it’s worked in a different area."
        : "M means the shift is mentored. +1 means it ends the next day.",
    ),
    isGrid &&
      canEditShifts &&
      step(
        "drafts",
        { mark: "[data-draft]" },
        "A dashed outline shows a draft",
        "A draft is a change that hasn’t been published, so staff can’t see it yet. If someone else made the change, their name appears on it.",
      ),
    isGrid &&
      canEditShifts &&
      step(
        "changes",
        { mark: "[data-publish-badge]", within: CELL },
        "See what was published",
        "After you publish, click Highlight Changes in the banner. New shifts have a green ring, and other changes have a label.",
      ),
    isGrid &&
      canEditShifts &&
      step(
        "publishing",
        { mark: ".dg-publish-bracket" },
        "Brackets show what’s published",
        "They appear when only some days are published, so you know which ones staff can see.",
      ),
    step(
      "people",
      { mark: "[data-away-run-bar]" },
      "Gray bars show who’s unavailable",
      canEditShifts
        ? "The person is away, hasn’t started yet or has left. A lock next to a name means that person is suspended."
        : "The person is away, hasn’t started yet or has left.",
    ),
    isGrid &&
      step(
        "past",
        { mark: "[data-correction-mark], [data-past][data-slot='cell']", within: CELL },
        "Shaded days have passed",
        "These days show what was published. A small clock means the day was corrected afterward.",
      ),
    isGrid &&
      step(
        "counts",
        { mark: "[data-tally-row]" },
        "Check your staffing",
        "The rows at the bottom count each shift. Green means it has enough staff, and red means it’s short.",
      ),
  ];
  return steps
    .filter((shown) => shown !== false)
    .map((shown) => ({
      ...shown,
      marks: { set: shown.id, canEdit: canEditShifts, hasAreas },
    }));
}
