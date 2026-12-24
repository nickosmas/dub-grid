import type { PermissionContext } from "@dubgrid/authz";

export const GUIDE_IDS = [
  "schedule-tour",
  "marks-tour",
  "views-tour",
  "people-tour",
  "person-tour",
  "invite-tour",
  "auto-build",
  "change-day",
  "fill-day",
  "copy-shift",
  "fill-week",
  "publish-changes",
  "correct-day",
  "answer-requests",
  "offer-shift",
  "swap-shift",
  "pick-up-shift",
  "add-person",
  "change-status",
] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

/** A tour points things out on the real schedule; a lesson is done in the sandbox. */
export type TourId = Extract<GuideId, `${string}-tour`>;
export type LessonId = Exclude<GuideId, TourId>;
/**
 * Next week has the sandbox's empty days, and none of your own shifts there has
 * started. The one after it holds nothing yet.
 */
export function weeksAhead(lesson: LessonId): number {
  if (lesson === "fill-week") return 2;
  const isNextWeek = [
    "fill-day",
    "copy-shift",
    "publish-changes",
    "offer-shift",
    "swap-shift",
    "pick-up-shift",
  ].includes(lesson);
  return isNextWeek ? 1 : 0;
}
/** A Sunday's own week has no past day in it. */
export const opensOnYesterday = (lesson: LessonId) => lesson === "correct-day";
/** Guides about one person start on the list, which opens someone for them. */
export const startsOnPerson = (guide: GuideId) =>
  guide === "person-tour" || guide === "change-status";
export const isLesson = (guide: GuideId): guide is LessonId => !guide.endsWith("-tour");

/** What is remembered as seen: every guide, the hint on a first draft, and the sandbox. */
export const SEEN_IDS = [...GUIDE_IDS, "first-draft", "sandbox"] as const;
export type SeenId = (typeof SEEN_IDS)[number];

export interface Guide {
  id: GuideId;
  title: string;
  description: string;
}

export interface GuideGroup {
  title: string;
  guides: Guide[];
}

/** The guides for one page of the app. */
export interface GuideTopic {
  title: string;
  path: string;
  groups: GuideGroup[];
}

const PEOPLE_GUIDES: readonly GuideId[] = [
  "people-tour",
  "person-tour",
  "invite-tour",
  "add-person",
  "change-status",
];
/** The page a guide starts on. */
export const pathOf = (guide: GuideId) => (PEOPLE_GUIDES.includes(guide) ? "/people" : "/schedule");

type Offered = Pick<
  PermissionContext,
  | "canViewSchedule"
  | "canEditShifts"
  | "canPublishSchedule"
  | "canApproveShiftRequests"
  | "canViewStaff"
  | "canViewEmployeeDetails"
  | "canManageEmployees"
> & {
  /** They have a row of their own on the schedule. */
  isOnSchedule: boolean;
  canOpenSandbox: boolean;
  /** Nobody can be invited from the sandbox. */
  isInSandbox: boolean;
  isPhone: boolean;
};

const guide = (id: GuideId, title: string, description: string): Guide => ({
  id,
  title,
  description,
});

const SANDBOX_GROUP = "Try it in the sandbox";
/** A topic's groups, without the ones that came out empty. */
const groupsOf = (tours: GuideGroup, lessons: Guide[]): GuideGroup[] =>
  [tours, { title: SANDBOX_GROUP, guides: lessons }].filter(({ guides }) => guides.length > 0);

function scheduleLessons({
  canEditShifts,
  canPublishSchedule,
  canApproveShiftRequests,
  isOnSchedule,
  isPhone,
}: Offered): Guide[] {
  if (!canEditShifts) {
    if (!isOnSchedule) return [];
    return [
      guide("offer-shift", "How to offer a shift", "See what happens when you give one up."),
      guide("swap-shift", "How to swap a shift", "See how a trade with a teammate works."),
      guide("pick-up-shift", "How to pick up an open shift", "See how you ask for one."),
    ];
  }
  const lessons: Guide[] = [];
  // Schedule Builder isn't on a phone.
  if (!isPhone) {
    lessons.push(guide("auto-build", "How Auto-build works", "See how it fills short shifts."));
  }
  lessons.push(
    guide("change-day", "How to change someone’s day", "See what each day on the schedule offers."),
    guide("fill-day", "How to fit more into a day", "Add a second shift, an absence or a note."),
  );
  // A phone has no right-click or drag.
  if (!isPhone) {
    lessons.push(
      guide(
        "copy-shift",
        "How to copy and move shifts",
        "See the quick ways, and what they replace.",
      ),
    );
  }
  lessons.push(
    guide("fill-week", "How to fill a week", "See how to start from a schedule you have."),
  );
  if (canPublishSchedule) {
    lessons.push(
      guide("publish-changes", "How publishing works", "See what staff can see, and when."),
      guide("correct-day", "How to correct a past day", "See what a correction changes."),
    );
  }
  if (canApproveShiftRequests) {
    lessons.push(
      guide("answer-requests", "How to answer requests", "See what approving or declining does."),
    );
  }
  return lessons;
}

function scheduleTopic(person: Offered): GuideTopic {
  const tours = [
    person.canEditShifts
      ? guide("schedule-tour", "Tour of the Schedule", "What everything on the page means.")
      : guide(
          "schedule-tour",
          "Tour of your schedule",
          "Where your shifts are and what the marks mean.",
        ),
    guide(
      "marks-tour",
      "What the marks mean",
      "Corners, dots, stripes and everything else a shift can carry.",
    ),
    guide(
      "views-tour",
      "Ways to view the schedule",
      "What Day, 1 Week, 2 Weeks and Month are for.",
    ),
  ];
  return {
    title: "Schedule",
    path: "/schedule",
    groups: groupsOf(
      { title: "Get to know the schedule", guides: tours },
      person.canOpenSandbox ? scheduleLessons(person) : [],
    ),
  };
}

function peopleTopic(person: Offered): GuideTopic {
  const { canManageEmployees, canViewEmployeeDetails, canOpenSandbox, isInSandbox } = person;
  const tours = canManageEmployees
    ? [guide("people-tour", "Tour of People", "Find, add and change the people you schedule.")]
    : [];
  if (canViewEmployeeDetails) {
    tours.push(
      guide("person-tour", "Tour of a person’s page", "Status, details, access and history."),
    );
  }
  if (canManageEmployees && !isInSandbox) {
    tours.push(
      guide("invite-tour", "How to invite someone", "What they get, and what you choose."),
    );
  }
  const lessons =
    canManageEmployees && canOpenSandbox
      ? [
          guide("add-person", "How to add someone", "See what a new person needs."),
          ...(canViewEmployeeDetails
            ? [
                guide(
                  "change-status",
                  "How to change someone’s status",
                  "See what Away, Suspended and Offboarded do.",
                ),
              ]
            : []),
        ]
      : [];
  return {
    title: "People",
    path: "/people",
    groups: groupsOf({ title: "Get to know People", guides: tours }, lessons),
  };
}

/** The guides that match what someone can do; none means Learn DubGrid isn't offered. */
export function guidesFor(person: Offered): GuideTopic[] {
  const topics: GuideTopic[] = [];
  if (person.canViewSchedule) topics.push(scheduleTopic(person));
  if (person.canViewStaff) topics.push(peopleTopic(person));
  return topics.filter(({ groups }) => groups.length > 0);
}
