import { describe, expect, it } from "vitest";
import type { AdminPermissions } from "@dubgrid/domain";
import {
  buildInitialPermissions,
  countPermissionLevels,
  permissionLevels,
  permissionModuleNotes,
  grantsAdminPermission,
  PERMISSION_CATEGORY_LABELS,
  PERMISSION_CATEGORY_ORDER,
  PERMISSION_MODULES,
} from "./permission-modules";

describe("permission list order", () => {
  it("lists the areas in the order work happens, grouped as the editors show them", () => {
    const grouped = PERMISSION_CATEGORY_ORDER.map((category) => ({
      group: PERMISSION_CATEGORY_LABELS[category],
      areas: PERMISSION_MODULES.filter((m) => m.category === category).map((m) => m.title),
    }));

    expect(grouped).toEqual([
      {
        group: "Scheduling and staff",
        areas: ["Schedule", "Recurring shifts", "Publish schedule", "Shift requests", "Staff"],
      },
      { group: "Dashboard and reports", areas: ["Dashboard", "Reports"] },
      {
        group: "Settings",
        areas: ["Departments & labels", "Shifts, jobs & schedule notes", "Coverage"],
      },
    ]);
  });

  it("keeps each group's rows together, so the flat list reads the same as the grouped one", () => {
    const flat = PERMISSION_MODULES.map((m) => m.category);
    const firstSeen = PERMISSION_CATEGORY_ORDER.map((c) => flat.indexOf(c));
    expect(firstSeen).toEqual([...firstSeen].sort((a, b) => a - b));
    for (const category of PERMISSION_CATEGORY_ORDER) {
      const first = flat.indexOf(category);
      const last = flat.lastIndexOf(category);
      expect(flat.slice(first, last + 1).every((c) => c === category)).toBe(true);
    }
  });
});

describe("permissionModuleNotes (F-247)", () => {
  const recurring = PERMISSION_MODULES.find((mod) => mod.note?.includes("Schedule: Edit"));

  it("keeps a row's own note beside what another switch grants it", () => {
    expect(recurring).toBeDefined();
    const mod = recurring!;
    const perms = Object.fromEntries(
      [...mod.viewKeys, ...mod.editKeys].map((key) => [key, true]),
    ) as never;
    const notes = permissionModuleNotes(mod, perms);
    expect(notes).toContain(mod.note);
    expect(notes.length).toBeGreaterThanOrEqual(1);
  });

  it("is empty for a row with nothing to say", () => {
    const plain = PERMISSION_MODULES.find((mod) => !mod.note && mod.viewKeys.length === 0);
    if (plain) expect(permissionModuleNotes(plain, {} as never)).toEqual([]);
  });
});

describe("grantsAdminPermission (F-249)", () => {
  it("is true when a switch goes on", () => {
    expect(grantsAdminPermission({ canEditShifts: false }, { canEditShifts: true })).toBe(true);
  });

  it("is false when switches only go off", () => {
    expect(grantsAdminPermission({ canEditShifts: true }, { canEditShifts: false })).toBe(false);
  });

  it("reads a key the stored set leaves out as its default, not as off", () => {
    expect(grantsAdminPermission(null, null)).toBe(false);
    expect(grantsAdminPermission({}, {})).toBe(false);
  });

  it("ignores keys an editor can't change", () => {
    expect(
      grantsAdminPermission({ canManageOrgSettings: false }, { canManageOrgSettings: true }),
    ).toBe(false);
  });
});

describe("permissionLevels", () => {
  it("counts the levels the editor shows, whatever stored keys sit behind them (F-246)", () => {
    const everything = Object.fromEntries(
      PERMISSION_MODULES.flatMap((m) => [...m.viewKeys, ...m.editKeys]).map((key) => [key, true]),
    ) as unknown as AdminPermissions;
    const levels = permissionLevels(buildInitialPermissions(everything));

    expect(levels.every((level) => level.on)).toBe(true);
    expect(new Set(levels.map((level) => level.label)).size).toBe(levels.length);
    expect(countPermissionLevels(buildInitialPermissions(everything))).toEqual({
      enabled: levels.length,
      total: levels.length,
    });
    expect(levels.map((level) => level.label)).toContain("Staff: Edit");
  });
});
