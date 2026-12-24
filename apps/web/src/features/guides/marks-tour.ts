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
      "Stripes are absences",
      "The number is how many days in a row it lasts. Beside a shift, it covers the part of the shift they miss.",
    ),
    step(
      "requests",
      { mark: "[data-request-fold], [data-request-would-get]", within: CELL },
      "A folded corner is a waiting request",
      `Gray waits for a teammate. Amber waits for ${canEditShifts ? "a manager" : "approval"}. A dashed outline is a shift someone has asked for.`,
    ),
    hasNotes &&
      step(
        "notes",
        { mark: "[data-note-dots]", within: CELL },
        "Dots are schedule notes",
        canEditShifts
          ? "Each color is a different note. A hollow dot isn’t published yet. Point at the shift to read them."
          : "Each color is a different note. Point at the shift to read them.",
      ),
    step(
      "extras",
      { mark: "[data-area-wing], [data-mentored-badge]", within: CELL },
      "A shift can carry more marks",
      hasAreas
        ? "Letters on its side name the area it’s worked in, when that isn’t the area you’re reading. M means it’s mentored. +1 means it ends the next day."
        : "M means it’s mentored. +1 means it ends the next day.",
    ),
    isGrid &&
      canEditShifts &&
      step(
        "drafts",
        { mark: "[data-draft]" },
        "A dashed color outline isn’t published yet",
        "Staff can’t see it. A name on it is whoever made the change, when it wasn’t you.",
      ),
    isGrid &&
      canEditShifts &&
      step(
        "changes",
        { mark: "[data-publish-badge]", within: CELL },
        "Highlight Changes shows what was published",
        "It’s in the banner after a publish. A green ring is new, and a word says what else happened to a shift.",
      ),
    isGrid &&
      canEditShifts &&
      step(
        "publishing",
        { mark: ".dg-publish-bracket" },
        "Brackets show what staff can see",
        "They appear over the days when only some of them are published.",
      ),
    step(
      "people",
      { mark: "[data-away-run-bar]" },
      "Gray bars are days someone can’t work",
      canEditShifts
        ? "They’re away, haven’t started yet, or have left. A lock beside a name means the person is suspended and can’t sign in."
        : "They’re away, haven’t started yet, or have left.",
    ),
    isGrid &&
      step(
        "past",
        { mark: "[data-correction-mark], [data-past][data-slot='cell']", within: CELL },
        "Shaded days have passed",
        "A small clock marks a day that was corrected afterward.",
      ),
    isGrid &&
      step(
        "counts",
        { mark: "[data-tally-row]" },
        "Red at the bottom means a shift is short",
        "Each row counts one shift. Green has enough people.",
      ),
  ];
  return steps
    .filter((shown) => shown !== false)
    .map((shown) => ({
      ...shown,
      marks: { set: shown.id, canEdit: canEditShifts, hasAreas },
    }));
}
