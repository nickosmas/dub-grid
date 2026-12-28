type Crop = [left: number, top: number, width: number, height: number];

interface Shot {
  /** The app's screens: Learn DubGrid's, the Help page's own, or a phone's. */
  from: "guides" | "help" | "phone";
  of: string;
  /** Ends where no words, icon or button do, which `crops.test.ts` checks. */
  crop: Crop;
  /** The corner shown on a topic's card, for a picture that has one. */
  peek?: Crop;
  /** What each line of the picture's key is about, in the same order. */
  points?: Crop[];
}

interface HelpPicture {
  shot: Shot;
  /** The same screen where the organization's schedule names each shift in full. */
  named?: Shot;
  /** The widest it stands on a page. */
  widest: number;
  /** The screen goes on past the picture, which then ends with its ground. */
  goesOn?: true;
  /** What to notice, a line for each of the shot's points. */
  key?: string[];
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

/** A close-up of what a passage explains, with each part numbered in a key. */
const closeUp = (
  shot: Shot,
  points: [line: string, point: Crop, named?: Crop][],
  { widest = shot.crop[2], named }: { widest?: number; named?: Shot } = {},
): HelpPicture => ({
  shot: { ...shot, points: points.map(([, point]) => point) },
  named: named && { ...named, points: points.map(([, point, other]) => other ?? point) },
  widest,
  key: points.map(([line]) => line),
});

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
  memberDay: whole(help("memberDay", 960, 312)),
  month: top(guide("monthView", [0, 60, 960, 525])),
  tools: opened(guide("toolsMenu", [0, 0, 258, 219])),
  draft: opened(guide("draftBanner", [0, 0, 928, 50])),
  claim: opened(guide("claim", [0, 0, 480, 190])),
  asked: opened(guide("asked", [0, 0, 760, 322])),
  recurring: top(help("recurring", 936, 410)),
  home: whole(guide("home", [6, 58, 1076, 609], [6, 58, 1037, 354])),
  reports: top(guide("reports", [0, 14, 1317, 590], [0, 14, 668, 238])),
  alerts: whole(help("alerts", 860, 480, [0, 0, 484, 183])),
  alertSettings: whole(help("alertSettings", 868, 575)),
  people: top(guide("people", [0, 8, 997, 462], [0, 8, 996, 372])),
  memberPeople: top(help("memberPeople", 960, 470, [0, 0, 960, 352])),
  person: top(guide("person", [0, 65, 1024, 420])),
  addStaff: opened(guide("addStaff", [0, 0, 976, 505])),
  invite: opened(guide("invite", [0, 27, 360, 94])),
  status: opened(guide("status", [0, 0, 540, 308])),
  access: { shot: help("access", 520, 285, [0, 0, 486, 166]), widest: WINDOW_WIDTH },
  permissions: top(help("permissions", 680, 500)),
  profile: top(guide("profile", [0, 62, 1024, 505], [0, 60, 484, 182])),
  security: top(help("security", 868, 406)),
  calendar: whole(help("calendar", 868, 237, [0, 0, 460, 173])),
  settings: top(guide("settings", [0, 0, 1100, 502], [0, 0, 828, 285])),
  shifts: top(help("shifts", 820, 438, [0, 0, 774, 274])),
  jobs: top(help("jobs", 820, 455)),
  absences: top(help("absences", 820, 435)),
  rules: top(help("rules", 820, 402)),
  display: top(help("display", 820, 400)),
  departments: whole(help("departments", 820, 621)),
  roles: whole(help("roles", 820, 422)),
  certifications: whole(help("certifications", 820, 404)),
  notes: whole(help("notes", 820, 291)),
  coverage: top(help("coverage", 820, 476)),
  labels: whole(help("labels", 820, 419)),
  activity: top(help("activity", 820, 542)),
  billing: top(help("billing", 820, 490)),
  gridParts: closeUp(
    guide("schedule", [0, 135, 652, 533]),
    [
      ["Open Shifts: shifts that still need someone.", [17, 246, 635, 77], [17, 203, 940, 43]],
      ["A person's row, one day in each column.", [17, 324, 635, 52], [17, 247, 940, 52]],
      ["A shift.", [361, 328, 89, 44], [436, 251, 167, 44]],
      ["A shift with a request waiting.", [459, 381, 90, 43], [611, 303, 167, 44]],
      [
        "An absence, always striped. Days in a row are one bar.",
        [361, 589, 287, 43],
        [436, 511, 517, 44],
      ],
      ["How many are scheduled. Red means short.", [17, 637, 635, 31], [17, 560, 940, 63]],
    ],
    { widest: PAGE_WIDTH, named: guide("scheduleNames", [0, 90, 957, 540]) },
  ),
  toolbarDates: closeUp(guide("schedule", [0, 0, 365, 58]), [
    ["Move back or forward.", [16, 14, 158, 38]],
    ["Go to the current period.", [182, 14, 71, 38]],
    ["Choose Day, 1 Week, 2 Weeks or Month.", [261, 14, 91, 38]],
  ]),
  toolbarTools: closeUp(guide("schedule", [750, 0, 210, 58]), [
    ["Schedule Builder.", [762, 14, 40, 38]],
    ["Shift requests, with how many need you.", [810, 14, 64, 38]],
    ["More tools, such as Print and Bulk Delete.", [882, 14, 62, 38]],
  ]),
  dayParts: closeUp(
    guide("dayView", [0, 130, 960, 319]),
    [
      ["Who works, and what needs a look.", [16, 136, 220, 20]],
      ["A schedule area. Select it to fold it.", [37, 212, 172, 30]],
      ["A shift, from when it starts to when it ends.", [487, 259, 221, 26]],
      ["A change staff can't see yet.", [708, 373, 221, 26]],
      ["Ask for more staff that day.", [71, 415, 102, 22]],
    ],
    { widest: PAGE_WIDTH },
  ),
  dayChoices: closeUp(
    guide("day", [0, 0, 480, 518]),
    [
      ["Whose day it is.", [25, 24, 356, 46]],
      ["The schedule area to work in.", [25, 91, 430, 38]],
      ["Shifts this person can work, with their times.", [25, 146, 284, 194]],
      ["Absences, for the whole day.", [25, 361, 430, 153]],
    ],
    { widest: 340 },
  ),
  shiftParts: closeUp(
    guide("shiftDay", [0, 0, 480, 482]),
    [
      ["The shift and its schedule area.", [25, 91, 430, 66]],
      ["Start or end at a different time.", [340, 250, 115, 38]],
      ["Repeat it on other days.", [25, 332, 430, 38]],
      ["Take it off the day.", [25, 386, 430, 38]],
      ["Work a second shift the same day.", [25, 432, 211, 34]],
      ["Record a late arrival or an early leave.", [244, 432, 211, 34]],
    ],
    { widest: 340 },
  ),
  cellMenu: closeUp(guide("shiftMenu", [0, 0, 160, 117]), [
    ["Copy this day.", [5, 5, 150, 32]],
    ["Put a copied day here.", [5, 39, 150, 32]],
    ["Take everything off this day.", [5, 80, 150, 32]],
  ]),
  pastDayParts: closeUp(
    guide("pastDay", [0, 0, 480, 356]),
    [
      ["The day as it was worked, to read.", [25, 91, 430, 138]],
      ["Change it. Staff aren't sent an alert.", [21, 305, 438, 38]],
    ],
    { widest: 340 },
  ),
  requestMarks: closeUp(
    guide("schedule", [454, 377, 199, 104]),
    [
      ["An amber corner: a manager has to decide.", [459, 381, 90, 43], [611, 303, 167, 44]],
      ["Dashed: the shift this person would get.", [459, 433, 90, 43], [611, 355, 167, 44]],
    ],
    { widest: 260, named: guide("scheduleNames", [607, 299, 350, 104]) },
  ),
  offerParts: closeUp(
    guide("offer", [0, 78, 480, 316]),
    [
      ["Choose Drop shift.", [25, 91, 211, 40]],
      ["Offer it to teammates. It stays yours until a claim is approved.", [25, 145, 430, 75]],
      ["Or call off, if you can't work it.", [25, 232, 430, 95]],
      ["Send it to everyone who can work it.", [25, 343, 430, 38]],
    ],
    { widest: 340 },
  ),
  tradeParts: closeUp(
    guide("trade", [0, 78, 480, 356]),
    [
      ["Choose Swap, then a teammate's shift.", [244, 91, 211, 40]],
      ["The shift you give up.", [41, 158, 397, 72]],
      ["The shift you get.", [41, 250, 397, 94]],
      ["Ask your teammate.", [312, 369, 126, 38]],
    ],
    { widest: 340 },
  ),
  requestParts: closeUp(
    guide("requests", [0, 0, 760, 246]),
    [
      ["The day of the shift.", [31, 55, 46, 40]],
      ["Who asked. The arrow says a pickup, a swap or a call-off.", [105, 119, 42, 40]],
      ["What they ask for.", [149, 119, 342, 40]],
      ["Your answer.", [540, 56, 157, 38]],
      ["Open the details.", [709, 185, 24, 32]],
    ],
    { widest: PAGE_WIDTH },
  ),
  phoneHome: phone("home"),
  phoneChanges: phone("chg"),
} satisfies Record<string, HelpPicture>;

export type HelpPictureName = keyof typeof HELP_PICTURES;

export const helpPicture = (name: HelpPictureName): HelpPicture => HELP_PICTURES[name];
