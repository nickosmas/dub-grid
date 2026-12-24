import type { PermissionContext } from "@dubgrid/authz";

export const GUIDE_IDS = [
  "schedule-tour",
  "marks-tour",
  "views-tour",
  "auto-build",
  "change-day",
  "answer-requests",
  "offer-shift",
  "swap-shift",
  "pick-up-shift",
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

/** A tour points things out on the real schedule; a lesson is done in the sandbox. */
export type TourId = Extract<GuideId, `${string}-tour`>;
export type LessonId = Exclude<GuideId, TourId>;
/** Lessons about your own shifts open on next week, where none has started. */
export const opensOnNextWeek = (lesson: LessonId) =>
  lesson === "offer-shift" || lesson === "swap-shift" || lesson === "pick-up-shift";
export const isLesson = (guide: GuideId): guide is LessonId => !guide.endsWith("-tour");

/** What is remembered as seen: every guide, the hint on a first draft, and the sandbox. */
export const SEEN_IDS = [...GUIDE_IDS, "first-draft", "sandbox"] as const;
export type SeenId = (typeof SEEN_IDS)[number];

export interface Guide {
  id: GuideId;
  title: string;
  description: string;
  /** The page it runs on. */
  path: string;
}

export interface GuideGroup {
  title: string;
  guides: Guide[];
}

type Offered = Pick<
  PermissionContext,
  "canViewSchedule" | "canEditShifts" | "canApproveShiftRequests"
> & {
  /** They have a row of their own on the schedule. */
  isOnSchedule: boolean;
  canOpenSandbox: boolean;
  isPhone: boolean;
};

const lesson = (id: LessonId, title: string, description: string): Guide => ({
  id,
  title,
  description,
  path: "/schedule",
});

function lessonsFor({ canEditShifts, canApproveShiftRequests, isOnSchedule, isPhone }: Offered) {
  if (!canEditShifts) {
    if (!isOnSchedule) return [];
    return [
      lesson("offer-shift", "How to offer a shift", "See what happens when you give one up."),
      lesson("swap-shift", "How to swap a shift", "See how a trade with a teammate works."),
      lesson("pick-up-shift", "How to pick up an open shift", "See how you ask for one."),
    ];
  }
  const lessons: Guide[] = [];
  // Schedule Builder isn't on a phone.
  if (!isPhone) {
    lessons.push(lesson("auto-build", "How Auto-build works", "See how it fills short shifts."));
  }
  lessons.push(
    lesson(
      "change-day",
      "How to change someone’s day",
      "See what each day on the schedule offers.",
    ),
  );
  if (canApproveShiftRequests) {
    lessons.push(
      lesson("answer-requests", "How to answer requests", "See what approving or declining does."),
    );
  }
  return lessons;
}

/** The guides that match what someone can do; none means Learn DubGrid isn't offered. */
export function guidesFor(person: Offered): GuideGroup[] {
  if (!person.canViewSchedule) return [];
  const groups: GuideGroup[] = [
    {
      title: "Get to know the schedule",
      guides: [
        {
          id: "schedule-tour",
          ...(person.canEditShifts
            ? { title: "Tour of the Schedule", description: "What everything on the page means." }
            : {
                title: "Tour of your schedule",
                description: "Where your shifts are and what the marks mean.",
              }),
          path: "/schedule",
        },
        {
          id: "marks-tour",
          title: "What the marks mean",
          description: "Corners, dots, stripes and everything else a shift can carry.",
          path: "/schedule",
        },
        {
          id: "views-tour",
          title: "Ways to view the schedule",
          description: "What Day, 1 Week, 2 Weeks and Month are for.",
          path: "/schedule",
        },
      ],
    },
  ];
  const lessons = person.canOpenSandbox ? lessonsFor(person) : [];
  if (lessons.length > 0) groups.push({ title: "Try it in the sandbox", guides: lessons });
  return groups;
}
