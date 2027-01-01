// What each picture on the Help page shows, and where its numbers stand. Every
// part is named by its words in the app and measured when the screen is taken,
// so a change in the app moves the picture and its numbers together. The line
// beside each number is in apps/web/src/features/help/pictures/crops.ts.

/** The words alone. */
const words = (said, nth) => ({ as: "words", words: said, nth });
/** The button, field or card the words are in. */
const box = (said, nth) => ({ as: "box", words: said, nth });
/** A label with the control it belongs to. */
const field = (said, nth) => ({ as: "field", words: said, nth });
/** The words and the switch or button on their line, without what is around them. */
const beside = (said, nth) => ({ as: "beside", words: said, nth });
/** What the words are in, at least this wide. */
const row = (said, width, nth) => ({ as: "row", words: said, width, nth });
const css = (selector, nth) => ({ css: selector, nth });
const tour = (name, nth) => css(`[data-tour~="${name}"]`, nth);
/** The colors to choose from. */
const COLORS = css('[role="radiogroup"][aria-label="Color"]');
const piece = (name) => css(`[data-piece="${name}"]`);

/** A schedule area's heading, after the tab that names it. */
const GRID_HEADING = words("Skilled Nursing", 1);
const COUNTS = [css("[data-tally-row]", 0), css("[data-tally-row]", 1)];

const SCHEDULE = {
  openShifts: {
    top: GRID_HEADING,
    bottom: COUNTS,
    corner: 750,
    points: {
      open: piece("open"),
      staffed: css('[data-tally-status="covered"]'),
      short: css('[data-tally-status="short"]'),
    },
  },
  gridParts: {
    top: css(".dg-grid-sticky-group"),
    bottom: COUNTS,
    right: piece("day-0-3"),
    points: {
      open: piece("open"),
      person: piece("row-0"),
      shift: piece("day-0-1"),
      request: piece("day-1-2"),
      absence: [piece("day-5-1"), piece("day-5-3")],
      counts: COUNTS,
    },
  },
};
/**
 * Whole rows, from the dates down, as far as the last day with a mark. No two
 * numbers stand on days above each other, where one box would cover the other's
 * tag. A mark on two people, as a swap is, takes both in one box. Every mark is
 * in the first three days: full names make the days wide, and no more fit.
 */
const marks = (last, points) => ({
  top: css(".dg-grid-sticky-group"),
  bottom: piece(`row-${last}`),
  right: piece("day-0-3"),
  points,
});
const REQUEST_MARKS = {
  requestMarks: marks(2, {
    claimed: css(".dg-open-shift-btn"),
    teammate: [piece("day-0-0"), piece("day-1-0")],
    manager: piece("day-0-2"),
    claimer: [piece("day-2-1"), piece("day-2-2")],
  }),
};
/** The pointer is on the row; in a row with no open shifts, on one day of it. */
const openRow = (button) => ({
  addButton: {
    top: css(".dg-grid-sticky-group"),
    bottom: piece("row-0"),
    right: piece("day-0-3"),
    points: { open: css(".dg-open-shifts-row > *", 0), add: button },
  },
});
const OPEN_ROW = openRow(css(".dg-open-shift-add", 2));
const OPEN_ROW_EMPTY = openRow(css(".dg-open-shift-add"));
const DRAFT_MARKS = {
  draftMarks: marks(2, {
    changed: piece("day-0-0"),
    added: piece("day-0-2"),
    author: piece("day-1-1"),
    removed: piece("day-2-0"),
  }),
};
const PUBLISHED_MARKS = {
  publishedMarks: marks(4, {
    changed: piece("day-0-0"),
    added: piece("day-0-2"),
    removed: piece("day-1-1"),
    givenAway: piece("day-2-0"),
    calledOff: piece("day-2-2"),
    swapped: [piece("day-3-1"), piece("day-4-1")],
    pickedUp: piece("day-4-0"),
  }),
};
const TOOLS = {
  around: 14,
  points: {
    builder: css('button[aria-label*="Schedule Builder"]'),
    requests: tour("schedule-requests"),
    tools: tour("toolbar-tools-btn"),
  },
};
const BUILT = { schedule: { top: GRID_HEADING, bottom: COUNTS, corner: 746 } };

/** By the screen each is part of: Learn DubGrid's first, then the Help page's own. */
export const GUIDE_CROPS = {
  schedule: {
    ...SCHEDULE,
    toolbarDates: {
      around: 14,
      points: {
        step: tour("schedule-period"),
        today: box("Today"),
        view: css(".dg-view-picker button"),
      },
    },
    toolbarIcons: TOOLS,
  },
  scheduleNames: SCHEDULE,
  toolbarWide: {
    toolbarTools: { ...TOOLS, points: { ...TOOLS.points, builder: box("Schedule Builder") } },
  },
  built: BUILT,
  builtNames: BUILT,
  monthView: {
    month: {
      top: words("Sun"),
      bottom: css(".dg-month__grid"),
      points: {
        count: css(".dg-month-row"),
        absent: css(".dg-month-day__off"),
        short: css(".dg-month-short"),
        draft: css(".dg-month-draft-hint"),
        request: css(".dg-month-fold"),
      },
    },
  },
  dayView: {
    dayParts: {
      top: words("12", 0),
      bottom: row("Add open shift", 300),
      points: {
        area: words("Skilled Nursing", 1),
        shift: box("Day Shift"),
        change: box("New, not published"),
        add: box("Add open shift"),
      },
    },
  },
  toolsMenu: {
    tools: {
      points: {
        reuse: [box("Import Previous Schedule"), box("Fill from Recurring Schedules")],
        remove: box("Bulk Delete"),
        share: [box("Print"), box("Export CSV")],
        history: box("Publish History"),
      },
    },
  },
  draftBanner: {
    draft: {
      points: {
        changes: words("Draft changes"),
        discard: box("Discard"),
        publish: box("Publish"),
      },
    },
  },
  day: {
    dayChoices: {
      bottom: box("Education / Training"),
      points: {
        person: words("Thomas Crawford"),
        area: css('[role="tablist"], [role="radiogroup"], .dg-span-tabs'),
        shifts: [words("Day Shift"), box("Partial")],
        absences: [words("Absences"), box("Education / Training")],
      },
    },
  },
  shiftDay: {
    shiftParts: {
      bottom: tour("add-absence"),
      points: {
        shift: box("Day Shift"),
        time: box("Set custom time"),
        repeat: [words("Repeating"), box("Make repeating")],
        remove: box("Remove shift"),
        second: box("Add another shift"),
        absence: tour("add-absence"),
      },
    },
  },
  shiftMenu: {
    cellMenu: { points: { copy: box("Copy"), paste: box("Paste"), clear: box("Clear") } },
  },
  pastDay: {
    pastDayParts: {
      bottom: tour("correct-day"),
      points: { day: box("Day Shift"), correct: tour("correct-day") },
    },
  },
  offer: {
    offerParts: {
      top: tour("edit-panel-coverage-btn"),
      bottom: box("Offer to everyone"),
      points: {
        drop: tour("edit-panel-coverage-btn"),
        offer: tour("edit-panel-coverage-pickup-btn"),
        callOff: tour("edit-panel-coverage-calloff-btn"),
      },
    },
  },
  trade: {
    tradeParts: {
      top: tour("edit-panel-swap-btn"),
      points: {
        swap: tour("edit-panel-swap-btn"),
        give: [words("You give"), words("Skilled Nursing", 0)],
        get: [words("You get"), words("Skilled Nursing", 1)],
        ask: box("Request swap"),
      },
      bottom: box("Request swap"),
    },
  },
  callOff: { callOffParts: { points: { callOff: tour("edit-panel-coverage-calloff-btn") } } },
  requests: {
    requestParts: {
      bottom: words("Sick call-off"),
      points: {
        day: [words("Tue"), words("Dec 29")],
        what: [words("Thomas Crawford"), words("Pickup")],
        answer: [box("Decline"), box("Approve")],
      },
    },
  },
  claim: { claim: {} },
  asked: {
    asked: {
      bottom: words("Swap"),
      points: {
        find: css("input"),
        what: [words("Diane Patterson"), words("Swap")],
        answer: [box("Decline"), tour("request-accept")],
      },
    },
  },
  people: {
    people: {
      corner: 996,
      bottom: row("Diane Patterson", 600),
      points: { tabs: tour("people-tabs"), search: css("input"), add: tour("people-add") },
    },
  },
  addOne: {
    addStaff: {
      points: {
        name: [field("First name"), field("Last name")],
        email: tour("add-staff-email"),
        invite: css('[data-slot="invite-on-save"]'),
        areas: words("Schedule Areas"),
        another: box("Add another person"),
        add: box("Add 1"),
      },
    },
  },
  invite: {
    invite: {
      top: css('[data-slot="invite-on-save"]'),
      bottom: css('[data-slot="invite-on-save"]'),
      room: 5,
      points: { invite: words("Invite to the app"), role: box("User") },
    },
  },
  person: {
    person: {
      bottom: css('[data-tour="person-tabs"] [role="tablist"]'),
      points: {
        header: words("Diane Patterson"),
        status: tour("person-status"),
        tabs: css('[data-tour="person-tabs"] [role="tablist"]'),
        pager: tour("person-pager"),
      },
    },
  },
  statusWindow: {
    status: {
      points: {
        choice: [box("Away"), box("Offboarded")],
        reason: css('input[placeholder^="Reason"], textarea[placeholder^="Reason"]'),
        dates: [field("Starts"), field("Return date")],
        changes: [words("Changes"), words("Their shifts from today"), words("Open requests")],
        confirm: box("Mark away"),
      },
    },
  },
  reports: {
    reports: {
      corner: 668,
      points: {
        filters: css('[data-testid="reports-filter-controls"]'),
        run: tour("reports-run"),
        export: tour("reports-export"),
      },
    },
  },
  settings: {
    settings: { corner: 828, points: { sections: tour("settings-sidebar") } },
  },
  home: {
    home: {
      corner: 1037,
      points: {
        week: tour("home-week"),
        shift: tour("home-shift"),
        open: words("Open shifts for you"),
      },
    },
  },
  profile: {
    profile: {
      corner: 484,
      bottom: box("Save"),
      points: { tabs: css('[role="tablist"]'), email: tour("profile-email") },
    },
  },
};

export const HELP_CROPS = {
  requestMarks: REQUEST_MARKS,
  requestMarksNames: REQUEST_MARKS,
  openRow: OPEN_ROW,
  openRowNames: OPEN_ROW,
  openRowEmpty: OPEN_ROW_EMPTY,
  openRowEmptyNames: OPEN_ROW_EMPTY,
  draftMarks: DRAFT_MARKS,
  draftMarksNames: DRAFT_MARKS,
  publishedMarks: PUBLISHED_MARKS,
  publishedMarksNames: PUBLISHED_MARKS,
  alerts: { alerts: { corner: 484 } },
  alertOpen: {
    alertOpen: {
      points: {
        isNew: css('button > span[aria-hidden][style*="border-radius: 50%"]'),
        change: [words("Before"), words("After")],
        open: words("Open Thu"),
      },
    },
  },
  alertSettings: {
    alertSettings: {
      bottom: row("Security alerts", 400),
      points: { inApp: words("In-App"), email: words("Email") },
    },
  },
  security: {
    security: {
      bottom: words("Today at 7:10"),
      points: {
        password: box("Change password"),
        twoFactor: box("Set up two-factor"),
        device: words("Mac"),
        signOut: words("Sign out"),
      },
    },
  },
  calendar: { calendar: { corner: 460 } },
  calendarLinks: {
    calendarLinks: {
      points: {
        apps: [box("Apple Calendar"), box("Outlook")],
        link: box("Copy link"),
        off: box("Turn off"),
        replace: box("Replace link"),
      },
    },
  },
  privacy: {
    privacy: {
      points: { cookies: box("Manage cookies"), remove: box("Request account deletion") },
    },
  },
  memberDay: {
    memberDay: {
      points: {
        working: words("3 working"),
        shift: box("Day Shift"),
        open: box("Open Evening Shift"),
        claim: box("Claim"),
      },
    },
  },
  access: {
    access: {
      corner: 486,
      points: { role: field("Access role"), permissions: box("Edit permissions") },
    },
  },
  permissions: { permissions: { points: { view: words("View"), edit: words("Edit") } } },
  importStaff: {
    importStaff: {
      points: {
        file: box("Drop a CSV"),
        needs: [words("What the file needs"), words("Names that match"), words("Optional:")],
        template: box("Download template"),
      },
    },
  },
  memberPeople: { memberPeople: { corner: 960 } },
  invited: {
    invited: {
      left: box("Invited"),
      points: { state: words("Invited"), resend: box("Resend"), revoke: box("Revoke") },
    },
  },
  shiftNotes: {
    shiftNotes: {
      top: words("Schedule notes"),
      bottom: field("Doctor visit"),
      points: { note: field("Training") },
    },
  },
  repeating: {
    repeating: {
      points: {
        often: field("Frequency"),
        days: field("Days of the week"),
        start: [words("Start date"), box("Mon, Dec 28")],
        ends: [words("Ends"), words("After a number")],
        count: box("31 shifts"),
      },
    },
  },
  absenceBeside: {
    absenceBeside: {
      bottom: box("Remove"),
      points: {
        kind: row("Sick", 300),
        when: [box("Left early"), box("Arrived late")],
        time: field("Left at"),
        remove: box("Remove"),
      },
    },
  },
  assignOpen: {
    assignOpen: {
      points: {
        shift: row("Sunday, December 27", 300),
        free: box("Laura Marshall"),
        assign: box("Assign to schedule"),
      },
    },
  },
  addOpen: {
    addOpen: {
      points: {
        shift: field("Shift"),
        job: field("Job"),
        many: field("How many"),
        add: box("Add open shift"),
      },
    },
  },
  print: {
    print: {
      points: {
        view: field("VIEW"),
        size: field("FONT SIZE"),
        areas: row("All Schedule Areas", 300),
        preview: box("Preview"),
      },
    },
  },
  bulkDelete: {
    bulkDelete: {
      bottom: css('[aria-label^="Thomas Crawford, Mon 28"]'),
      points: {
        picked: [
          css('[aria-label^="Margaret Sullivan, Mon 28"]'),
          css('[aria-label^="Margaret Sullivan, Tue 29"]'),
        ],
        review: box("Review removal"),
      },
    },
  },
  builder: {
    builder: {
      points: {
        build: box("Build schedule"),
        suggestions: words("Staffed / needed"),
        short: box("1/2"),
      },
    },
  },
  suggestions: {
    suggestions: {
      top: words("Tuesday, December 29"),
      points: { all: box("Apply all"), one: box("Schedule Carol"), apply: box("Schedule") },
    },
  },
  plan: {
    plan: {
      bottom: words("Applying changes"),
      points: {
        plan: words("Auto-build plans"),
        after: row("Short shifts", 160),
        apply: [box("Discard"), box("Apply")],
      },
    },
  },
  publishWindow: {
    publishWindow: {
      points: { gaps: words("This publish"), yours: box("Your drafts"), publish: box("Publish") },
    },
  },
  discardWindow: {
    discardWindow: { points: { yours: box("Your drafts"), discard: box("Discard my drafts") } },
  },
  recurring: {
    recurring: {
      bottom: row("Carol Henderson", 600),
      points: {
        day: css('[role="gridcell"], td', 2),
        preference: words("No preference"),
        find: css("input"),
      },
    },
  },
  recurringDay: {
    recurringDay: {
      points: {
        work: [words("Day Shift"), box("Partial")],
        absences: [words("Absences"), box("Sick"), box("Unpaid Leave")],
        clear: box("Clear selection"),
        done: box("Done"),
      },
    },
  },
  preferences: {
    preferences: {
      points: { any: box("Any shift"), some: box("Prefers some"), only: box("Only some") },
    },
  },
  labels: { labels: {} },
  departments: {
    departments: {
      points: {
        department: css("input"),
        area: css("input", 1),
        addArea: box("Add schedule area"),
        addDepartment: box("Add department"),
        teams: words("Administrative Teams"),
      },
    },
  },
  roles: {
    roles: {
      bottom: box("Archive"),
      // The headings above the list say these first.
      points: {
        name: field("Name", 1),
        limit: field("Can limit jobs", 1),
        requires: words("Certification needed", 1),
      },
    },
  },
  certifications: { certifications: {} },
  display: {
    display: {
      bottom: box("Full Names"),
      points: { codes: box("Short Codes"), names: box("Full Names") },
    },
    displayStaff: {
      top: words("What staff see after"),
      points: {
        changed: [beside("What changed"), words("Staff see each changed")],
        who: [beside("Who published"), words("Staff see the publisher")],
      },
    },
  },
  rules: { rules: {} },
  shifts: {
    shifts: {
      corner: 774,
      bottom: box("Add Shift"),
      points: {
        name: field("Name"),
        code: field("Code"),
        color: field("Color"),
        times: [field("Start"), field("End")],
        rest: field("Break"),
        add: box("Add Shift"),
      },
    },
  },
  jobs: {
    jobs: {
      bottom: box("Archive"),
      points: {
        without: row("Allow shifts without", 400),
        name: field("Job name"),
        short: field("Grid abbreviation"),
        placement: box("Where it is worked"),
        times: box("Which shifts it is worked on"),
        who: box("Who can work it"),
      },
    },
  },
  absences: {
    absences: {
      bottom: box("Archive"),
      points: {
        code: field("Code", 1),
        name: field("Name", 1),
        color: COLORS,
      },
    },
  },
  coverage: {
    coverage: {
      points: {
        same: row("Same every day", 100),
        least: field("Every day"),
        most: field("Maximum staff"),
      },
    },
  },
  notes: {
    notes: {
      points: {
        name: field("Name"),
        color: COLORS,
        add: box("Add schedule note"),
      },
    },
  },
  billing: {
    billing: {
      bottom: box("Seats in use"),
      points: {
        left: [words("11"), words("days")],
        start: box("Start subscription"),
        seats: box("Seats in use"),
      },
    },
  },
  activity: {
    activity: {
      points: {
        period: [box("Day"), box("Month")],
        search: css("input"),
        kind: box("All activity"),
        auto: words("Show automatic updates"),
      },
    },
  },
  activityEntry: {
    activityEntry: {
      points: { who: words("Dec 22"), before: words("Before"), after: words("After") },
    },
  },
  deleteOrganization: { deleteOrganization: {} },
  acceptInvitation: {
    acceptInvitation: {
      points: {
        expires: words("This invitation expires"),
        email: field("Email"),
        password: [field("Password"), field("Confirm password")],
        accept: box("Set password"),
      },
    },
  },
  login: {
    login: {
      points: {
        organization: words("Willow Creek"),
        forgot: words("Forgot password?"),
        other: words("Use a different"),
      },
    },
    loginForgot: { points: { forgot: words("Forgot password?") } },
  },
  forgotPassword: {
    forgotPassword: { points: { email: field("Email"), send: box("Send reset link") } },
  },
};
