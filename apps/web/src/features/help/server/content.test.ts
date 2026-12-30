// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildPermissionContext } from "@dubgrid/authz";
import { describe, expect, it } from "vitest";
import type { AdminPermissions } from "@/types";
import { COMMON_QUESTIONS } from "../common-questions";
import type { HelpBlock, HelpGroup, HelpRun } from "../types";
import { HELP_GROUPS } from "./access";
import { helpFor, readHelpSource, slugOf } from "./content";
import { HELP_PICTURES, type HelpPictureName } from "../pictures/crops";
import { GROUP_PICTURES, isPassage, SECTION_PICTURES } from "./pictures";

const files = HELP_GROUPS.flatMap((group) => group.pages.map((page) => page.file));
const docs = JSON.parse(
  readFileSync(path.join(process.cwd(), "../../docs/docs.json"), "utf8"),
) as unknown;

function navigationPages(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(navigationPages);
  if (typeof node !== "object" || node === null) return [];
  return Object.entries(node).flatMap(([key, value]) =>
    key === "pages" && Array.isArray(value)
      ? value.flatMap((page) => (typeof page === "string" ? [page] : navigationPages(page)))
      : navigationPages(value),
  );
}

const help = (role: string, granted?: Partial<AdminPermissions>) =>
  helpFor(buildPermissionContext(role, "org-1", (granted as AdminPermissions) ?? null));

const pagesOf = (groups: HelpGroup[]) => groups.flatMap((group) => group.pages);
const slugsOf = (groups: HelpGroup[]) => pagesOf(groups).map((page) => page.slug);
const sectionsOf = (groups: HelpGroup[], slug: string) =>
  pagesOf(groups)
    .find((page) => page.slug === slug)!
    .blocks.flatMap((block) => (block.type === "section" ? [block.id] : []));

const runsOf = (block: HelpBlock): HelpRun[] => {
  if (block.type === "section" || block.type === "subsection") return [{ text: block.text }];
  if (block.type === "pictures") return [];
  if (block.type === "table") return [...block.head, ...block.rows.flat()].flat();
  return block.runs;
};

const textOf = (runs: HelpRun[]) => runs.map((run) => run.text).join("");
const wordsIn = (runs: HelpRun[]) => textOf(runs).split(/\s+/).filter(Boolean).length;

/** Every admin permission off, so a test turns on only the one it is about. */
const nothing = Object.fromEntries(
  Object.entries(buildPermissionContext("super_admin", "org-1"))
    .filter(([key, value]) => key.startsWith("can") && value === true)
    .map(([key]) => [key, false]),
) as Partial<AdminPermissions>;

describe("the help pages", () => {
  it("lists every page the documentation has, once", () => {
    expect([...files].sort()).toEqual(navigationPages(docs).sort());
    expect(new Set(files.map(slugOf)).size).toBe(files.length);
  });

  it.each(files)("reads %s with no markup left over", async (file) => {
    const page = await readHelpSource(file);
    expect(page.title).not.toBe("");
    expect(page.description).not.toBe("");
    expect(page.blocks.length).toBeGreaterThan(1);
    const text = page.blocks.flatMap(runsOf).filter((run) => run.style !== "code");
    for (const run of text)
      expect(run.text).not.toMatch(/\*\*|`|\]\(|<\/?[A-Za-z]|&[a-z]+;|\\|\b_|_\b/);
  });

  // Long blocks are where people stop reading: split them, or make them a list.
  it.each(files)("keeps %s easy to scan", async (file) => {
    const { blocks } = await readHelpSource(file);
    const tooLong = blocks.flatMap((block) => {
      if (block.type === "table") return block.rows.flat().filter((cell) => wordsIn(cell) > 35);
      if (block.type === "item") return wordsIn(block.runs) > 35 ? [block.runs] : [];
      if (block.type === "paragraph") return wordsIn(block.runs) > 60 ? [block.runs] : [];
      return [];
    });
    expect(tooLong.map((runs) => `${wordsIn(runs)} words: ${textOf(runs).slice(0, 80)}`)).toEqual(
      [],
    );
  });

  it("names a real section in every section rule", async () => {
    for (const { file, sections } of HELP_GROUPS.flatMap((group) => group.pages)) {
      const { blocks } = await readHelpSource(file);
      const ids = blocks.flatMap((block) => (block.type === "section" ? [block.id] : []));
      for (const id of Object.keys(sections ?? {})) expect(ids, file).toContain(id);
    }
  });

  it("points every link, and every common question, at a section that exists", async () => {
    const all = await help("super_admin");
    const sources = await Promise.all(files.map(readHelpSource));
    const linkCount = (blocks: HelpBlock[]) =>
      blocks.flatMap(runsOf).filter((run) => run.href).length;
    expect(linkCount(pagesOf(all).flatMap((page) => page.blocks))).toBe(
      linkCount(sources.flatMap((page) => page.blocks)),
    );
    for (const { page, section } of COMMON_QUESTIONS) {
      const blocks = pagesOf(all).find((candidate) => candidate.slug === page)?.blocks ?? [];
      const ids = blocks.map((block) => ("id" in block ? block.id : null));
      expect(ids, `${page}#${section}`).toContain(section);
    }
  });
});

describe("who can read what", () => {
  it("gives a Super Admin every page", async () => {
    expect(slugsOf(await help("super_admin"))).toEqual(files.map(slugOf));
  });

  it("gives a User only what a User can use", async () => {
    const groups = await help("user");
    expect(slugsOf(groups)).toEqual([
      "introduction",
      "onboarding",
      "learn-dubgrid",
      "schedule-grid",
      "coverage-and-open-shifts",
      "shift-requests",
      "dashboard",
      "alerts",
      "mobile-navigation",
      "mobile-schedule",
      "roster",
      "profile",
      "security-and-sessions",
      "notification-privacy-and-data-controls",
      "roles",
      "integrations-and-exports",
    ]);
    expect(groups.map((group) => group.title)).not.toContain("Settings");
    expect(sectionsOf(groups, "schedule-grid")).not.toContain("editing-shifts");
    expect(sectionsOf(groups, "coverage-and-open-shifts")).not.toContain("schedule-builder");
    expect(sectionsOf(groups, "dashboard")).not.toContain("for-super-admins-and-admins");
    expect(sectionsOf(groups, "roster")).toEqual(["the-directory", "in-the-dubgrid-app"]);
  });

  it("ignores permissions left on a User's record", async () => {
    const all = Object.fromEntries(Object.keys(nothing).map((key) => [key, true]));
    expect(slugsOf(await help("user", all))).toEqual(slugsOf(await help("user")));
  });

  it("never gives an Admin the Super Admin pages, whatever is granted", async () => {
    const all = Object.fromEntries(Object.keys(nothing).map((key) => [key, true]));
    const groups = await help("admin", all);
    const missing = files.map(slugOf).filter((slug) => !slugsOf(groups).includes(slug));
    expect(missing).toEqual([
      "quickstart",
      "schedule-rules-and-display",
      "organization-activity-and-controls",
      "billing",
    ]);
    expect(sectionsOf(groups, "organization")).not.toContain("the-details");
    expect(sectionsOf(groups, "admin-permissions")).not.toContain("changing-an-admins-permissions");
  });

  it.each([
    ["canEditShifts", ["schedule-tools", "draft-publish", "real-time-collaboration"]],
    ["canPublishSchedule", ["draft-publish"]],
    ["canViewRecurringShifts", ["recurring-shifts"]],
    ["canViewReports", ["reports"]],
    ["canViewEmployeeDetails", ["detail-page"]],
    ["canManageEmployees", ["detail-page", "invitations"]],
    ["canViewScheduleDefinitions", ["organization", "shifts-jobs-and-absences"]],
    ["canViewCoverageRequirements", ["organization", "coverage-requirements"]],
    ["canViewIndicatorTypes", ["organization", "roles-certifications-and-indicators"]],
  ] as const)("opens the matching pages to an Admin with only %s", async (permission, pages) => {
    const without = slugsOf(await help("admin", nothing));
    const withIt = slugsOf(await help("admin", { ...nothing, [permission]: true }));
    expect(withIt.filter((slug) => !without.includes(slug))).toEqual(pages);
  });

  it.each(["user", "admin"])("leaves a %s no link to a page they can't open", async (role) => {
    const groups = await help(role);
    const open = new Set(slugsOf(groups));
    const links = pagesOf(groups)
      .flatMap((page) => page.blocks.flatMap(runsOf))
      .flatMap((run) => (run.href?.startsWith("/help") ? [run.href] : []));
    expect(links.length).toBeGreaterThan(5);
    for (const href of links) {
      expect(open, href).toContain(/page=([a-z0-9-]+)/.exec(href)?.[1]);
    }
  });

  it("leaves no words behind that only introduced a removed link", async () => {
    for (const role of ["user", "admin"]) {
      for (const page of pagesOf(await help(role))) {
        for (const block of page.blocks) {
          if (
            block.type === "table" ||
            block.type === "pictures" ||
            block.type === "section" ||
            block.type === "subsection"
          )
            continue;
          const text = block.runs.map((run) => run.text).join("");
          expect(text, page.slug).not.toMatch(/\(see (the )?\)|\b[Ss]ee (the )?\./);
        }
      }
    }
  });
});

const picturesOf = (groups: HelpGroup[]) => [
  ...groups.flatMap(({ picture }) => (picture ? [picture] : [])),
  ...pagesOf(groups).flatMap(({ blocks }) =>
    blocks.flatMap((block) => (block.type === "pictures" ? block.names : [])),
  ),
];

/** Pictures with a button or a page that a regular user never has. */
const MANAGER_PICTURES: HelpPictureName[] = [
  ...[
    "toolbarTools",
    "draftMarks",
    "publishedMarks",
    "phoneApprove",
    "dayParts",
    "dayChoices",
    "shiftParts",
    "cellMenu",
  ],
  ...["pastDayParts", "month", "tools", "draft", "requestParts", "recurring"],
  ...["reports", "people", "person", "addStaff", "invite", "status", "access", "permissions"],
  ...["settings", "shifts", "jobs", "absences", "rules", "display", "departments", "roles"],
  ...["certifications", "notes", "coverage", "labels", "activity", "billing"],
  ...["shiftNotes", "absenceBeside", "repeating", "assignOpen", "addOpen", "print", "bulkDelete"],
  ...["builder", "suggestions", "plan", "publishWindow", "discardWindow", "recurringDay"],
  ...["preferences", "importStaff", "invited", "displayStaff", "activityEntry"],
  ...["deleteOrganization"],
] as HelpPictureName[];

describe("the help pictures", () => {
  it("places each one at a section or step that exists", async () => {
    for (const [file, places] of Object.entries(SECTION_PICTURES)) {
      const { blocks } = await readHelpSource(file);
      const known = blocks.flatMap((block) => {
        if (block.type === "section" || block.type === "subsection") return [block.id];
        return block.type === "step" ? [`step-${block.number}`] : [];
      });
      for (const place of Object.keys(places)) {
        if (!place.includes("/")) {
          expect(["", ...known], file).toContain(place);
          continue;
        }
        let heading = "";
        const passages = blocks.filter((block) => {
          if (block.type === "section" || block.type === "subsection") heading = block.id;
          return isPassage(place, heading, block);
        });
        expect(passages, `${file}: ${place}`).toHaveLength(1);
      }
    }
    expect(Object.keys(GROUP_PICTURES)).toEqual(HELP_GROUPS.map(({ title }) => title));
  });

  it("shows a User only screens a User has", async () => {
    const shown = picturesOf(await help("user"));
    expect(shown.length).toBeGreaterThan(8);
    expect(shown.filter((name) => MANAGER_PICTURES.includes(name))).toEqual([]);
  });

  it("shows an Admin with no permissions nothing they can't do", async () => {
    const shown = picturesOf(await help("admin", nothing));
    expect(shown.filter((name) => MANAGER_PICTURES.includes(name))).toEqual([]);
  });

  it("shows an Admin what each permission opens", async () => {
    const without = picturesOf(await help("admin", nothing));
    const approver = picturesOf(await help("admin", { ...nothing, canApproveShiftRequests: true }));
    expect(without).toContain("asked");
    expect(approver).toContain("requestParts");
    expect(approver).not.toContain("asked");
  });

  it("shows every picture to someone", async () => {
    const shown = new Set([
      ...picturesOf(await help("super_admin")),
      ...picturesOf(await help("user")),
    ]);
    expect(Object.keys(HELP_PICTURES).filter((name) => !shown.has(name as never))).toEqual([]);
  });
});
