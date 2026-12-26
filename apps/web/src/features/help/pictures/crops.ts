type Crop = [left: number, top: number, width: number, height: number];

interface Shot {
  /** The app's screens: Learn DubGrid's, the Help page's own, or a phone's. */
  from: "guides" | "help" | "phone";
  of: string;
  /** Ends where no words, icon or button do, which `crops.test.ts` checks. */
  crop: Crop;
  /** The corner shown on a topic's card, for a picture that has one. */
  peek?: Crop;
}

interface HelpPicture {
  shot: Shot;
  /** The same screen where the organization's schedule names each shift in full. */
  named?: Shot;
  /** The widest it stands on a page. */
  widest: number;
  /** The screen goes on past the picture, which then ends with its ground. */
  goesOn?: true;
}

const PAGE_WIDTH = 640;
const WINDOW_WIDTH = 400;

const guide = (of: string, crop: Crop, peek?: Crop): Shot => ({ from: "guides", of, crop, peek });
const help = (of: string, width: number, height: number, peek?: Crop): Shot => ({
  from: "help",
  of,
  crop: [0, 0, width, height],
  peek,
});
const phone = (of: string): HelpPicture => ({
  shot: { from: "phone", of, crop: [0, 0, 468, 745] },
  widest: 260,
  goesOn: true,
});

/** A screen seen whole, with its ground all round. */
const whole = (shot: Shot): HelpPicture => ({ shot, widest: PAGE_WIDTH });
/** The top of a screen that goes on. */
const top = (shot: Shot, named?: Shot): HelpPicture => ({
  shot,
  named,
  widest: PAGE_WIDTH,
  goesOn: true,
});
/** A window or menu, never larger than it is in the app. */
const opened = (shot: Shot): HelpPicture => {
  const width = shot.crop[2];
  return { shot, widest: Math.min(width, width > 600 ? PAGE_WIDTH : WINDOW_WIDTH) };
};

/** Every picture the Help page can show, and the part of the screen it shows. */
export const HELP_PICTURES = {
  schedule: top(
    guide("built", [0, 104, 960, 494], [0, 104, 746, 285]),
    guide("builtNames", [0, 104, 958, 484], [0, 104, 782, 295]),
  ),
  openShifts: top(
    guide("schedule", [0, 104, 960, 479], [0, 104, 750, 272]),
    guide("scheduleNames", [0, 104, 958, 455], [0, 104, 782, 298]),
  ),
  day: top(guide("dayView", [0, 130, 960, 540])),
  memberDay: whole(help("memberDay", 960, 312)),
  month: top(guide("monthView", [0, 60, 960, 525])),
  assign: opened(guide("day", [0, 0, 480, 518])),
  shift: opened(guide("shiftDay", [0, 0, 480, 518])),
  tools: opened(guide("toolsMenu", [0, 0, 258, 219])),
  draft: opened(guide("draftBanner", [0, 0, 928, 50])),
  offer: opened(guide("offer", [0, 0, 480, 394])),
  trade: opened(guide("trade", [0, 0, 480, 434])),
  claim: opened(guide("claim", [0, 0, 480, 190])),
  requests: opened(guide("requests", [0, 0, 760, 246])),
  asked: opened(guide("asked", [0, 0, 760, 322])),
  recurring: top(help("recurring", 936, 410)),
  home: whole(guide("home", [6, 58, 1076, 609], [6, 58, 1037, 354])),
  reports: top(guide("reports", [0, 14, 1317, 590], [0, 14, 634, 238])),
  alerts: whole(help("alerts", 860, 480, [0, 0, 484, 183])),
  alertSettings: whole(help("alertSettings", 868, 575)),
  people: top(guide("people", [0, 0, 997, 470], [0, 0, 996, 380])),
  memberPeople: top(help("memberPeople", 960, 470, [0, 0, 960, 352])),
  person: top(guide("person", [0, 65, 1024, 420])),
  addStaff: opened(guide("addStaff", [0, 0, 976, 505])),
  invite: opened(guide("invite", [0, 27, 360, 94])),
  status: opened(guide("status", [0, 0, 540, 308])),
  access: { shot: help("access", 520, 285, [0, 0, 486, 166]), widest: WINDOW_WIDTH },
  permissions: top(help("permissions", 680, 462)),
  profile: top(guide("profile", [0, 62, 1024, 505], [0, 60, 484, 182])),
  security: top(help("security", 868, 475)),
  calendar: whole(help("calendar", 868, 237, [0, 0, 460, 173])),
  settings: top(guide("settings", [0, 0, 1100, 502], [0, 0, 828, 285])),
  shifts: top(help("shifts", 820, 438, [0, 0, 774, 274])),
  jobs: top(help("jobs", 820, 455)),
  absences: top(help("absences", 820, 435)),
  rules: top(help("rules", 820, 402)),
  display: top(help("display", 820, 400)),
  departments: whole(help("departments", 820, 621)),
  roles: whole(help("roles", 820, 456)),
  certifications: whole(help("certifications", 820, 404)),
  notes: whole(help("notes", 820, 291)),
  coverage: top(help("coverage", 820, 476)),
  labels: whole(help("labels", 820, 419)),
  activity: top(help("activity", 820, 542)),
  billing: top(help("billing", 820, 490)),
  phoneHome: phone("home"),
  phoneChanges: phone("chg"),
} satisfies Record<string, HelpPicture>;

export type HelpPictureName = keyof typeof HELP_PICTURES;

export const helpPicture = (name: HelpPictureName): HelpPicture => HELP_PICTURES[name];
