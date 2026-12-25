type Crop = [left: number, top: number, width: number, height: number];

interface HelpPicture {
  /** The app's screens: Learn DubGrid's, the Help page's own, or a phone's. */
  from: "guides" | "help" | "phone";
  /** The picture's name there; schedules have one by shift code and one by full name. */
  of: string | { codes: string; names: string };
  crop: Crop;
  /** The widest it stands on a page. */
  widest: number;
  /** The screen goes on past the picture, which then ends with its ground. */
  goesOn?: true;
}

const BUILT = { codes: "built", names: "builtNames" };
const SHORT = { codes: "schedule", names: "scheduleNames" };

const PAGE_WIDTH = 640;
const WINDOW_WIDTH = 400;

const guide = (of: HelpPicture["of"], ...crop: Crop): HelpPicture => ({
  from: "guides",
  of,
  crop,
  widest: PAGE_WIDTH,
  goesOn: true,
});
/** A window or menu, never larger than it is in the app. */
const opened = (of: string, ...crop: Crop): HelpPicture => ({
  from: "guides",
  of,
  crop,
  widest: Math.min(crop[2], crop[2] > 600 ? PAGE_WIDTH : WINDOW_WIDTH),
});
const help = (of: string, width: number, height: number): HelpPicture => ({
  from: "help",
  of,
  crop: [0, 0, width, height],
  widest: PAGE_WIDTH,
});
const helpTop = (of: string, width: number, height: number): HelpPicture => ({
  ...help(of, width, height),
  goesOn: true,
});

/** Every picture the Help page can show, and the part of the screen it shows. */
export const HELP_PICTURES = {
  schedule: guide(BUILT, 0, 70, 960, 470),
  openShifts: guide(SHORT, 0, 70, 960, 470),
  day: guide("dayView", 0, 130, 960, 540),
  memberDay: help("memberDay", 960, 312),
  month: guide("monthView", 0, 40, 960, 540),
  assign: opened("day", 0, 0, 480, 476),
  shift: opened("shiftDay", 0, 0, 480, 476),
  tools: opened("toolsMenu", 0, 0, 259, 219),
  draft: opened("draftBanner", 0, 0, 928, 50),
  offer: opened("offer", 0, 0, 480, 394),
  trade: opened("trade", 0, 0, 480, 434),
  claim: opened("claim", 0, 0, 480, 190),
  requests: opened("requests", 0, 0, 760, 246),
  asked: opened("asked", 0, 0, 760, 322),
  recurring: helpTop("recurring", 936, 460),
  home: { from: "guides", of: "home", crop: [6, 58, 1076, 609], widest: PAGE_WIDTH },
  reports: guide("reports", 0, 14, 1317, 560),
  alerts: help("alerts", 860, 480),
  alertSettings: help("alertSettings", 868, 602),
  people: guide("people", 0, 0, 997, 440),
  memberPeople: helpTop("memberPeople", 960, 480),
  person: guide("person", 0, 30, 1024, 440),
  addStaff: opened("addStaff", 0, 0, 976, 500),
  invite: opened("invite", 0, 27, 360, 94),
  status: opened("status", 0, 0, 540, 308),
  access: { ...help("access", 520, 285), widest: WINDOW_WIDTH },
  permissions: helpTop("permissions", 680, 520),
  profile: guide("profile", 0, 60, 1024, 480),
  security: helpTop("security", 868, 480),
  calendar: help("calendar", 868, 237),
  settings: guide("settings", 0, 0, 1100, 470),
  shifts: helpTop("shifts", 820, 460),
  jobs: helpTop("jobs", 820, 460),
  absences: helpTop("absences", 820, 460),
  rules: helpTop("rules", 820, 480),
  display: helpTop("display", 820, 400),
  departments: help("departments", 820, 621),
  roles: help("roles", 820, 456),
  certifications: help("certifications", 820, 404),
  notes: help("notes", 820, 291),
  coverage: helpTop("coverage", 820, 520),
  labels: help("labels", 820, 419),
  activity: helpTop("activity", 820, 560),
  billing: helpTop("billing", 820, 500),
  phone: { from: "phone", of: "home", crop: [0, 0, 468, 984], widest: 210 },
  phoneTop: { from: "phone", of: "home", crop: [0, 0, 468, 700], widest: 260, goesOn: true },
  phoneChanges: { from: "phone", of: "chg", crop: [0, 0, 468, 984], widest: 210 },
} as const satisfies Record<string, HelpPicture>;

export type HelpPictureName = keyof typeof HELP_PICTURES;

export const helpPicture = (name: HelpPictureName): HelpPicture => HELP_PICTURES[name];
