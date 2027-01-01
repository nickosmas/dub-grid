import guideCrops from "@/features/guides/pictures/crops.json";
import helpCrops from "./crops.json";

type Box = [left: number, top: number, width: number, height: number];

/** What the picture scripts measured for one picture: `scripts/guide-pictures/help-crops.mjs`. */
interface Measured {
  crop: number[];
  /** The part a topic's card shows. */
  corner?: number[];
  /** Each numbered part, or null once the app no longer has it. */
  points?: Record<string, number[] | null>;
}

interface HelpPicture {
  /** The app's screens: Learn DubGrid's, the Help page's own, or a phone's. */
  from: "guides" | "help" | "phone";
  of: string;
  /** The same screen where the organization's schedule names each shift in full. */
  named?: string;
  /** The widest it stands on a page, when its own size doesn't say. */
  widest?: number;
  /** What to notice, a line for each part the picture numbers. */
  key?: Record<string, string>;
  /** What the picture shows, in a few words under it. */
  caption?: string;
  /** The same parts as they look elsewhere, by the picture's name in `crops.json`. */
  other?: { of: string; named?: string; name: string; caption: string };
}

const PAGE_WIDTH = 640;
const WINDOW_WIDTH = 400;
/** Tall windows, so the key beside one starts in view. */
const PANEL_WIDTH = 340;
/** The whole phone, down to its tab bar. */
const PHONE: Box = [0, 0, 468, 984];

const MEASURED: Record<"guides" | "help", Record<string, Record<string, Measured>>> = {
  guides: guideCrops,
  help: helpCrops,
};

const guide = (of: string, more: Partial<HelpPicture> = {}): HelpPicture => ({
  from: "guides",
  of,
  ...more,
});
const help = (of: string, more: Partial<HelpPicture> = {}): HelpPicture => ({
  from: "help",
  of,
  ...more,
});
const phone = (of: string, caption: string): HelpPicture => ({
  from: "phone",
  of,
  widest: 260,
  caption,
});

/** Every picture the Help page can show, and what its key says. */
export const HELP_PICTURES = {
  schedule: guide("built", { named: "builtNames" }),
  openShifts: guide("schedule", {
    named: "scheduleNames",
    widest: PAGE_WIDTH,
    key: {
      open: "Open Shifts: shifts that still need someone.",
      staffed: "Green: enough people are scheduled.",
      short: "Red: more people are needed.",
    },
  }),
  gridParts: guide("schedule", {
    named: "scheduleNames",
    widest: PAGE_WIDTH,
    key: {
      open: "Open Shifts: shifts that still need someone.",
      person: "A person's row, one day in each column.",
      shift: "A shift.",
      request: "A folded corner: a request is waiting.",
      absence: "An absence, always striped. Days in a row are one bar.",
      counts: "How many are scheduled. Green is enough, red is short.",
    },
  }),
  requestMarks: help("requestMarks", {
    named: "requestMarksNames",
    widest: PAGE_WIDTH,
    key: {
      claimed: "An open shift someone has claimed.",
      teammate: "Gray corner: a teammate has to answer.",
      manager: "Amber corner: a manager has to decide.",
      claimer: "Dashed outline: a shift this person would get.",
    },
  }),
  draftMarks: help("draftMarks", {
    named: "draftMarksNames",
    widest: PAGE_WIDTH,
    key: {
      changed: "Changed: staff still see the shift as it was.",
      added: "New: staff can't see it yet.",
      author: "A name: someone else made this draft.",
      removed: "Removed: it comes off when you publish.",
    },
  }),
  publishedMarks: help("publishedMarks", {
    named: "publishedMarksNames",
    widest: PAGE_WIDTH,
    key: {
      changed: "Changed: different from the last publish.",
      added: "Green ring: a new shift.",
      givenAway: "Given away: a teammate took it.",
      removed: "Removed: taken off.",
      pickedUp: "Picked up: taken from a teammate.",
      swapped: "Swapped: these two traded shifts.",
      calledOff: "Called off: this person can't work it.",
    },
  }),
  toolbarDates: guide("schedule", {
    key: {
      step: "Move back or forward.",
      today: "Go to the current period.",
      view: "Choose Day, 1 Week, 2 Weeks or Month.",
    },
  }),
  toolbarTools: guide("toolbarWide", {
    key: {
      builder: "Schedule Builder: check staffing and build the draft.",
      requests: "Shift requests, with how many need you.",
      tools: "More tools, such as Print and Bulk Delete.",
    },
    caption: "On a wide window",
    other: { of: "schedule", name: "toolbarIcons", caption: "On a smaller window" },
  }),
  month: guide("monthView", {
    widest: PAGE_WIDTH,
    key: {
      count: "How many work each shift, by schedule area.",
      absent: "How many people are absent.",
      short: "How many more people the day needs.",
      draft: "The day has changes that aren't published.",
      request: "A request waits on that day.",
    },
  }),
  dayParts: guide("dayView", {
    widest: PAGE_WIDTH,
    key: {
      area: "A schedule area. Select it to fold it.",
      shift: "A shift, from when it starts to when it ends.",
      change: "A change staff can't see yet.",
      add: "Ask for more staff that day.",
    },
  }),
  memberDay: help("memberDay", {
    widest: PAGE_WIDTH,
    key: {
      working: "How many people work that day, and how many more it needs.",
      shift: "A shift, from when it starts to when it ends.",
      open: "An open shift.",
      claim: "Ask to work it.",
    },
  }),
  dayChoices: guide("day", {
    widest: PANEL_WIDTH,
    key: {
      person: "Whose day it is.",
      area: "The schedule area to work in.",
      shifts: "Shifts this person can work, with their times.",
      absences: "Absences, for the whole day.",
    },
  }),
  shiftParts: guide("shiftDay", {
    widest: PANEL_WIDTH,
    key: {
      shift: "The shift and its schedule area.",
      time: "Start or end at a different time.",
      repeat: "Repeat it on other days.",
      remove: "Take it off the day.",
      second: "Work a second shift the same day.",
      absence: "Record a late arrival or an early leave.",
    },
  }),
  shiftNotes: help("shiftNotes", {
    widest: PANEL_WIDTH,
    key: { note: "Turn a schedule note on or off for this shift." },
  }),
  absenceBeside: help("absenceBeside", {
    widest: PANEL_WIDTH,
    key: {
      kind: "Why they missed part of the shift.",
      when: "Whether they left early or arrived late.",
      time: "The time they left or arrived.",
      remove: "Take the absence off.",
    },
  }),
  repeating: help("repeating", {
    widest: PANEL_WIDTH,
    key: {
      often: "How often it repeats.",
      days: "The days it falls on.",
      start: "The first day.",
      ends: "When it stops.",
      count: "How many shifts this makes.",
    },
  }),
  cellMenu: guide("shiftMenu", {
    key: {
      copy: "Copy this day.",
      paste: "Put a copied day here.",
      clear: "Take everything off this day.",
    },
  }),
  pastDayParts: guide("pastDay", {
    widest: PANEL_WIDTH,
    key: {
      day: "The day as it was worked, to read.",
      correct: "Change it. Staff aren't sent an alert.",
    },
  }),
  assignOpen: help("assignOpen", {
    widest: PANEL_WIDTH,
    key: {
      shift: "The open shift, and why it is open.",
      free: "Someone who can work it, and what they have that day.",
      assign: "Put the person you select on the draft.",
    },
  }),
  addButton: help("openRow", {
    named: "openRowNames",
    widest: PAGE_WIDTH,
    key: {
      open: "Point to the Open Shifts row.",
      add: "Select the button on the day that needs more people.",
    },
    caption: "When the row already has open shifts",
    other: {
      of: "openRowEmpty",
      named: "openRowEmptyNames",
      name: "addButton",
      caption: "When it has none",
    },
  }),
  addOpen: help("addOpen", {
    widest: PANEL_WIDTH,
    key: {
      shift: "The shift that needs more people.",
      job: "The job, if it needs one.",
      many: "How many more people.",
      add: "Staff see it right away.",
    },
  }),
  claim: guide("claim"),
  tools: guide("toolsMenu", {
    key: {
      reuse: "Fill this period from an earlier one or from recurring schedules.",
      remove: "Remove many shifts at once.",
      share: "Print the schedule or download it.",
      history: "See each earlier publish.",
    },
  }),
  print: help("print", {
    widest: PANEL_WIDTH,
    key: {
      view: "One week or two on a page.",
      size: "How large the words are.",
      areas: "Which schedule areas to print.",
      preview: "See the pages before you print.",
    },
  }),
  bulkDelete: help("bulkDelete", {
    widest: PAGE_WIDTH,
    key: { picked: "Days you've selected.", review: "Check the list before anything is removed." },
  }),
  builder: help("builder", {
    widest: PAGE_WIDTH,
    key: {
      build: "Have Auto-build plan the short shifts.",
      suggestions: "How many are scheduled out of how many are needed.",
      short: "A short shift.",
    },
  }),
  suggestions: help("suggestions", {
    widest: PAGE_WIDTH,
    key: {
      all: "Apply every suggestion for this day.",
      one: "One suggestion, and what it fixes.",
      apply: "Apply this suggestion.",
    },
  }),
  plan: help("plan", {
    widest: PAGE_WIDTH,
    key: {
      plan: "How much the plan changes, and for how many people.",
      after: "Short shifts before and after.",
      apply: "Put the plan in the draft, or drop it.",
    },
  }),
  draft: guide("draftBanner", {
    widest: PAGE_WIDTH,
    key: {
      changes: "How many changes staff can't see yet.",
      discard: "Throw the drafts away.",
      publish: "Let staff see them.",
    },
  }),
  publishWindow: help("publishWindow", {
    key: {
      gaps: "What this publish does to coverage.",
      yours: "The changes, by who made them.",
      publish: "Staff see the changes right away.",
    },
  }),
  discardWindow: help("discardWindow", {
    key: {
      yours: "The drafts you would lose.",
      discard: "Discard them. The published schedule stays.",
    },
  }),
  recurring: help("recurring", {
    widest: PAGE_WIDTH,
    key: {
      day: "A day of someone's regular week. Select it to change it.",
      preference: "The shifts and jobs they prefer.",
      find: "Find someone by name.",
    },
  }),
  recurringDay: help("recurringDay", {
    key: {
      work: "Work for that day of the week.",
      absences: "Or an absence, for the whole day.",
      clear: "Take away what you haven't saved.",
      done: "Keep your choice. Save it on the page.",
    },
  }),
  preferences: help("preferences", {
    key: {
      any: "Anything they're qualified for.",
      some: "These first, and others when needed.",
      only: "Auto-build never gives them anything else.",
    },
  }),
  offerParts: guide("offer", {
    widest: PANEL_WIDTH,
    key: {
      drop: "Choose Drop shift.",
      offer: "Offer it to teammates. It stays yours until a claim is approved.",
      callOff: "Or call off, if you can't work it.",
    },
  }),
  tradeParts: guide("trade", {
    widest: PANEL_WIDTH,
    key: {
      swap: "Choose Swap, then a teammate's shift.",
      give: "The shift you give up.",
      get: "The shift you get.",
      ask: "Ask your teammate.",
    },
  }),
  requestParts: guide("requests", {
    widest: PAGE_WIDTH,
    key: {
      day: "The day of the shift.",
      what: "Who is on the request, and what they ask for.",
      answer: "Your answer.",
    },
  }),
  asked: guide("asked", {
    widest: PAGE_WIDTH,
    key: {
      find: "Find a request, waiting or past.",
      what: "What a teammate asks of you.",
      answer: "Your answer.",
    },
  }),
  home: guide("home", {
    widest: PAGE_WIDTH,
    key: {
      week: "Your hours and your days.",
      shift: "The shift you're on, or your next one.",
      open: "Open shifts you could work.",
    },
  }),
  reports: guide("reports", {
    widest: PAGE_WIDTH,
    key: {
      filters: "Choose the report, its dates and what it covers.",
      run: "Show the report.",
      export: "Save it as a PDF or CSV.",
    },
  }),
  alerts: help("alerts", { widest: PAGE_WIDTH }),
  alertOpen: help("alertOpen", {
    widest: PAGE_WIDTH,
    key: {
      isNew: "New since you last looked.",
      change: "The day before and after the change.",
      open: "See that day on the schedule.",
    },
  }),
  alertSettings: help("alertSettings", {
    widest: PAGE_WIDTH,
    key: { inApp: "Show it on the Alerts page.", email: "Email it to you as well." },
  }),
  people: guide("people", {
    widest: PAGE_WIDTH,
    key: {
      tabs: "Choose a status, or All for everyone.",
      search: "Find someone by name.",
      add: "Add someone.",
    },
  }),
  memberPeople: help("memberPeople", { widest: PAGE_WIDTH }),
  person: guide("person", {
    widest: PAGE_WIDTH,
    key: {
      header: "Who this is.",
      status: "Where their status stands.",
      tabs: "Everything about them, by kind.",
      pager: "Go to the next person in the list.",
    },
  }),
  invited: help("invited", {
    key: {
      state: "When they were invited, and when the link stops working.",
      resend: "Send a new link.",
      revoke: "Stop the link from working.",
    },
  }),
  addStaff: guide("addOne", {
    widest: PAGE_WIDTH,
    key: {
      name: "Their first and last name.",
      email: "Where to send the invitation.",
      invite: "Tick it to invite them now, and choose their access role.",
      areas: "Where they work. Choose at least one.",
      another: "Add someone else at the same time.",
      add: "Add them, and send the invitation.",
    },
  }),
  importStaff: help("importStaff", {
    widest: PAGE_WIDTH,
    key: {
      file: "Choose your file.",
      needs: "What each row needs.",
      template: "Start from a file with the right columns.",
    },
  }),
  invite: guide("invite", {
    key: {
      invite: "Tick it, and they're emailed an invitation when you save.",
      role: "The access role they'll have.",
    },
  }),
  status: guide("statusWindow", {
    widest: PANEL_WIDTH,
    key: {
      choice: "The new status.",
      reason: "Why, if you want to say. Only managers see it.",
      dates: "When it starts and when they're back.",
      changes: "What happens when you confirm.",
      confirm: "Make the change.",
    },
  }),
  access: help("access", {
    widest: WINDOW_WIDTH,
    key: {
      role: "User, Admin or Super Admin.",
      permissions: "Choose what this Admin can see and change.",
    },
  }),
  permissions: help("permissions", {
    widest: PAGE_WIDTH,
    key: { view: "They can see it.", edit: "They can change it." },
  }),
  profile: guide("profile", {
    widest: PAGE_WIDTH,
    key: { tabs: "Your details, alerts and security.", email: "The email you sign in with." },
  }),
  security: help("security", {
    widest: PAGE_WIDTH,
    key: {
      password: "Set a new password.",
      twoFactor: "Ask for a code from your phone when you sign in.",
      device: "A device you're signed in on.",
      signOut: "Sign out that device.",
    },
  }),
  calendar: help("calendar", { widest: PAGE_WIDTH }),
  calendarLinks: help("calendarLinks", {
    widest: PAGE_WIDTH,
    key: {
      apps: "Add your shifts to one of these.",
      link: "Copy the link for any other calendar app.",
      off: "Stop sharing your shifts with calendar apps.",
      replace: "Make a new link. The old one stops working.",
    },
  }),
  privacy: help("privacy", {
    widest: PAGE_WIDTH,
    key: {
      cookies: "Change what you agreed to on this device.",
      remove: "Ask for your account to be deleted.",
    },
  }),
  acceptInvitation: help("acceptInvitation", {
    widest: PANEL_WIDTH,
    key: {
      expires: "When the link stops working.",
      email: "The address you were invited at.",
      password: "Choose a password, and type it again.",
      accept: "Join your organization.",
    },
  }),
  login: help("login", {
    widest: PANEL_WIDTH,
    key: {
      organization: "Your organization's name.",
      forgot: "Set a new password.",
      other: "Go to another organization.",
    },
  }),
  loginForgot: help("login", {
    widest: PANEL_WIDTH,
    key: { forgot: "Start here if you can't sign in." },
  }),
  forgotPassword: help("forgotPassword", {
    widest: PANEL_WIDTH,
    key: { email: "The email you sign in with.", send: "Get a link to set a new password." },
  }),
  settings: guide("settings", {
    widest: PAGE_WIDTH,
    key: { sections: "The sections of Settings." },
  }),
  shifts: help("shifts", {
    widest: PAGE_WIDTH,
    key: {
      name: "Its full name.",
      code: "A short code for the schedule.",
      color: "How it looks on the schedule.",
      times: "When it starts and ends.",
      rest: "An unpaid break, if it has one.",
      add: "Add another shift to this schedule area.",
    },
  }),
  jobs: help("jobs", {
    widest: PAGE_WIDTH,
    key: {
      without: "Let staff work a shift with no job.",
      name: "The job's name.",
      short: "What the schedule shows for it.",
      placement: "Where it is worked.",
      times: "Its shifts, and the time and color it has on each.",
      who: "Who can work it.",
    },
  }),
  absences: help("absences", {
    widest: PAGE_WIDTH,
    key: {
      code: "What the schedule shows.",
      name: "Its full name.",
      color: "The color of its stripes.",
    },
  }),
  rules: help("rules", { widest: PAGE_WIDTH }),
  display: help("display", {
    widest: PAGE_WIDTH,
    key: { codes: "Each shift by its code.", names: "Each shift by its full name." },
  }),
  displayStaff: help("display", {
    widest: PAGE_WIDTH,
    key: {
      changed: "Show staff what a changed shift was before.",
      who: "Show staff who published.",
    },
  }),
  departments: help("departments", {
    widest: PAGE_WIDTH,
    key: {
      department: "A department.",
      area: "A schedule area in it.",
      addArea: "Add a schedule area to this department.",
      addDepartment: "Add a department.",
      teams: "People with access who aren't on the schedule.",
    },
  }),
  roles: help("roles", {
    widest: PAGE_WIDTH,
    key: {
      name: "The role's name.",
      limit: "Let jobs ask for this role.",
      requires: "The certifications someone needs to hold it. Any one is enough.",
    },
  }),
  certifications: help("certifications", { widest: PAGE_WIDTH }),
  notes: help("notes", {
    widest: PAGE_WIDTH,
    key: {
      name: "What the schedule note says.",
      color: "The color of its dot on the schedule.",
      add: "Add another one.",
    },
  }),
  coverage: help("coverage", {
    widest: PAGE_WIDTH,
    key: {
      same: "Untick it to give each day its own number.",
      least: "Fewer than this is short.",
      most: "The most Auto-build will schedule.",
    },
  }),
  labels: help("labels", { widest: PAGE_WIDTH }),
  activity: help("activity", {
    widest: PAGE_WIDTH,
    key: {
      period: "Look at a day, a week or a month.",
      search: "Find entries by what they mention.",
      kind: "Show one kind of activity.",
      auto: "Hide what DubGrid did on its own.",
    },
  }),
  activityEntry: help("activityEntry", {
    key: {
      who: "When it happened and who did it.",
      before: "The day as it was.",
      after: "The day as it is, with what changed marked.",
    },
  }),
  deleteOrganization: help("deleteOrganization", { widest: PAGE_WIDTH }),
  billing: help("billing", {
    widest: PAGE_WIDTH,
    key: {
      left: "Days left in your free trial.",
      start: "Set up payment.",
      seats: "How many people take a seat now.",
    },
  }),
  phoneHome: phone("home", "Home, with your week"),
  phoneChanges: phone("chg", "What changed, day by day"),
  phoneRequests: phone("requests", "The Requests tab"),
  phoneClaim: phone("claim", "Taking an open shift"),
  phoneRequest: phone("request", "A swap waiting for your answer"),
  phoneApprove: phone("approve", "A request waiting for your approval"),
  phonePast: phone("past", "Past requests"),
  phoneReceipt: phone("receipt", "A past request, step by step"),
} satisfies Record<string, HelpPicture>;

export type HelpPictureName = keyof typeof HELP_PICTURES;

/** A picture ready to draw, its parts numbered in the order of its key. */
export interface HelpShot {
  from: HelpPicture["from"];
  of: string;
  crop: Box;
  corner?: Box;
  widest: number;
  caption?: string;
  parts: { line: string; box: Box; number: number }[];
  /** The same parts as they look elsewhere. */
  other?: HelpShot;
}

const middleOf = ([, top, , height]: Box) => top + height / 2;

/** Top to bottom, and across what stands on one line, whatever height each part is. */
const inReadingOrder = (a: { box: Box }, b: { box: Box }) => {
  const down = a.box[1] - b.box[1];
  const isOneLine = Math.abs(down) <= 8 || Math.abs(middleOf(a.box) - middleOf(b.box)) <= 4;
  return isOneLine ? a.box[0] - b.box[0] : down;
};

export function helpShot(name: HelpPictureName, hasNames = false): HelpShot {
  const picture: HelpPicture = HELP_PICTURES[name];
  const { from, named, widest, key = {}, caption, other } = picture;
  const of = (hasNames && named) || picture.of;
  if (from === "phone") {
    return { from, of, crop: PHONE, widest: widest ?? PHONE[2], caption, parts: [] };
  }
  const { crop, corner, points = {} } = MEASURED[from][of][name];
  // A part the app dropped leaves the picture, and its line leaves the key.
  const parts = Object.entries(key)
    .flatMap(([id, line]) => {
      const box = points[id];
      return box ? [{ id, line, box: box as Box }] : [];
    })
    .sort(inReadingOrder)
    .map((part, index) => ({ ...part, number: index + 1 }));
  const otherOf = (hasNames && other?.named) || other?.of;
  const elsewhere = other && otherOf && MEASURED[from][otherOf][other.name];
  return {
    from,
    of,
    crop: crop as Box,
    corner: corner as Box | undefined,
    widest: widest ?? Math.min(crop[2], WINDOW_WIDTH),
    caption,
    parts,
    ...(other &&
      elsewhere && {
        other: {
          from,
          of: otherOf,
          crop: elsewhere.crop as Box,
          widest: elsewhere.crop[2],
          caption: other.caption,
          parts: parts.flatMap((part) => {
            const box = elsewhere.points?.[part.id];
            return box ? [{ ...part, box: box as Box }] : [];
          }),
        },
      }),
  };
}
