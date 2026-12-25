import type { PermissionContext } from "@dubgrid/authz";

export const GUIDE_IDS = [
  "home-tour",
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
  "call-off",
  "answer-teammate",
  "add-person",
  "change-status",
  "reports-tour",
  "settings-tour",
  "profile-tour",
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
    "call-off",
    "answer-teammate",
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
export function pathOf(guide: GuideId): string {
  if (guide === "home-tour") return "/dashboard";
  if (guide === "profile-tour") return "/profile";
  if (guide === "reports-tour") return "/reports";
  if (guide === "settings-tour") return "/settings";
  return PEOPLE_GUIDES.includes(guide) ? "/people" : "/schedule";
}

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
  canOpenDashboard: boolean;
  canOpenReports: boolean;
  canOpenSettings: boolean;
  canOpenSandbox: boolean;
  /** Nobody can be invited from the sandbox. */
  isInSandbox: boolean;
  /** Guides show on a computer only. */
  isPhone: boolean;
  /** Lessons that can't be done here, because there is nothing to practice them on. */
  hiddenLessons: readonly LessonId[];
};

const guide = (id: GuideId, title: string, description: string): Guide => ({
  id,
  title,
  description,
});

const SANDBOX_GROUP = "Try it in Practice Mode";
/** A topic's groups, without the ones that came out empty. */
const groupsOf = (
  tours: GuideGroup,
  lessons: Guide[],
  { hiddenLessons }: Offered,
): GuideGroup[] => {
  const hidden = new Set<GuideId>(hiddenLessons);
  const guides = lessons.filter(({ id }) => !hidden.has(id));
  return [tours, { title: SANDBOX_GROUP, guides }].filter((group) => group.guides.length > 0);
};

function scheduleLessons({
  canEditShifts,
  canPublishSchedule,
  canApproveShiftRequests,
  isOnSchedule,
}: Offered): Guide[] {
  if (!canEditShifts) {
    if (!isOnSchedule) return [];
    return [
      guide("offer-shift", "How to offer a shift", "Give a shift to someone else."),
      guide("swap-shift", "How to swap a shift", "Trade shifts with a teammate."),
      guide("pick-up-shift", "How to pick up an open shift", "Claim a shift that needs staff."),
      guide("call-off", "How to call off", "Let your manager know you can’t work."),
      guide("answer-teammate", "How to answer a teammate", "Accept or decline a swap."),
    ];
  }
  const lessons = [
    guide("auto-build", "How Auto-build works", "Fill short shifts automatically."),
    guide("change-day", "How to change someone’s day", "Add, change or remove a shift or absence."),
    guide(
      "fill-day",
      "How to fit more into a day",
      "Add an absence and a schedule note beside a shift.",
    ),
    guide("copy-shift", "How to copy and move shifts", "Use the menu, shortcuts or drag and drop."),
    guide("fill-week", "How to fill a week", "Copy shifts from the previous schedule."),
  ];
  if (canPublishSchedule) {
    lessons.push(
      guide("publish-changes", "How publishing works", "Share your changes with staff."),
      guide("correct-day", "How to correct a past day", "Fix a mistake on a day that has passed."),
    );
  }
  if (canApproveShiftRequests) {
    lessons.push(
      guide("answer-requests", "How to answer requests", "Approve or decline what staff ask for."),
    );
  }
  return lessons;
}

function scheduleTopic(person: Offered): GuideTopic {
  const tours = [
    person.canEditShifts
      ? guide("schedule-tour", "Tour of the Schedule", "Learn your way around the schedule.")
      : guide(
          "schedule-tour",
          "Tour of your schedule",
          "Find your shifts, open shifts and requests.",
        ),
    guide("marks-tour", "What the marks mean", "Learn what the dots, corners and stripes show."),
    guide(
      "views-tour",
      "Ways to view the schedule",
      "Switch between Day, 1 Week, 2 Weeks and Month.",
    ),
  ];
  return {
    title: "Schedule",
    path: "/schedule",
    groups: groupsOf(
      { title: "Get to know the schedule", guides: tours },
      person.canOpenSandbox ? scheduleLessons(person) : [],
      person,
    ),
  };
}

function peopleTopic(person: Offered): GuideTopic {
  const { canManageEmployees, canViewEmployeeDetails, canOpenSandbox, isInSandbox } = person;
  const tours = canManageEmployees
    ? [guide("people-tour", "Tour of People", "Find, add and update your staff.")]
    : [];
  if (canViewEmployeeDetails) {
    tours.push(
      guide(
        "person-tour",
        "Tour of a person’s page",
        "See their status, details, access and history.",
      ),
    );
  }
  if (canManageEmployees && !isInSandbox) {
    tours.push(
      guide("invite-tour", "How to invite someone", "Give a staff member access to the app."),
    );
  }
  const lessons =
    canManageEmployees && canOpenSandbox
      ? [
          guide("add-person", "How to add someone", "Add a new staff member to your list."),
          ...(canViewEmployeeDetails
            ? [
                guide(
                  "change-status",
                  "How to change someone’s status",
                  "Mark someone as away, suspended or offboarded.",
                ),
              ]
            : []),
        ]
      : [];
  return {
    title: "People",
    path: "/people",
    groups: groupsOf({ title: "Get to know People", guides: tours }, lessons, person),
  };
}

/** A page with one tour and nothing to practice. */
const tourTopic = (title: string, heading: string, tour: Guide): GuideTopic => ({
  title,
  path: pathOf(tour.id),
  groups: [{ title: heading, guides: [tour] }],
});

const homeTopic = tourTopic(
  "Dashboard",
  "Get to know the Dashboard",
  guide("home-tour", "Tour of the Dashboard", "Learn your way around your home page."),
);
const reportsTopic = tourTopic(
  "Reports",
  "Get to know Reports",
  guide("reports-tour", "Tour of Reports", "Run, filter and export a report."),
);
const settingsTopic = tourTopic(
  "Settings",
  "Get to know Settings",
  guide("settings-tour", "Tour of Settings", "Set up the app for your organization."),
);
const profileTopic = tourTopic(
  "Profile",
  "Get to know your profile",
  guide("profile-tour", "Tour of your profile", "Update your details, calendar and alerts."),
);

/** The guides that match what someone can do; none means Learn DubGrid isn't offered. */
export function guidesFor(person: Offered): GuideTopic[] {
  if (person.isPhone) return [];
  const topics: GuideTopic[] = person.canOpenDashboard ? [homeTopic] : [];
  if (person.canViewSchedule) topics.push(scheduleTopic(person));
  if (person.canViewStaff) topics.push(peopleTopic(person));
  if (person.canOpenReports) topics.push(reportsTopic);
  if (person.canOpenSettings) topics.push(settingsTopic);
  topics.push(profileTopic);
  return topics.filter(({ groups }) => groups.length > 0);
}
