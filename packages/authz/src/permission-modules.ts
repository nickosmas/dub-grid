import { DEFAULT_ORGANIZATION_LABELS, type AdminPermissions } from "@dubgrid/domain";
import { ADMIN_DEFAULT_PERMS, VIEW_IMPLICATIONS } from "./permission-sets";

/**
 * The areas an Admin's permissions are set by, with a View and an Edit level
 * each, shared by web's permissions editor and the app's Permissions screen so
 * the two can't drift.
 */

export type PermissionKey = keyof AdminPermissions;

export type PermissionCategory = "CORE" | "INSIGHTS" | "SETTINGS";

/** Org-customizable terms the row descriptions mention. */
export interface PermissionEditorLabels {
  focusAreaLabel: string;
  certificationLabel: string;
  roleLabel: string;
}

export type PermissionModuleIcon =
  | "calendar"
  | "send"
  | "repeat"
  | "users"
  | "checkCircle"
  | "barChart"
  | "tag"
  | "settings"
  | "pieChart"
  | "fileText";

export interface PermissionModule {
  id: string;
  title: string;
  description: string | ((labels: PermissionEditorLabels) => string);
  icon: PermissionModuleIcon;
  category: PermissionCategory;
  viewKeys: PermissionKey[];
  editKeys: PermissionKey[];
  alwaysOnView?: boolean;
  /**
   * Keys owned by other rows that grant this row's view level on the server.
   * The row has no view key of its own, so the cell reports whether any of
   * these is on instead of showing a switch.
   */
  viewIncludedWith?: PermissionKey[];
  /** A dependency the switches cannot express, shown under the description. */
  note?: string;
}

export const PERMISSION_CATEGORY_ORDER: PermissionCategory[] = ["CORE", "INSIGHTS", "SETTINGS"];

export const PERMISSION_CATEGORY_LABELS: Record<PermissionCategory, string> = {
  CORE: "Scheduling and staff",
  INSIGHTS: "Dashboard and reports",
  SETTINGS: "Settings",
};

export const DEFAULT_PERMISSION_LABELS: PermissionEditorLabels = {
  focusAreaLabel: DEFAULT_ORGANIZATION_LABELS.focusArea,
  certificationLabel: DEFAULT_ORGANIZATION_LABELS.certification,
  roleLabel: DEFAULT_ORGANIZATION_LABELS.role,
};

function inSentence(label: string): string {
  return label.toLowerCase();
}

/** In the order work happens: build, publish and answer requests, then insights, then Settings in its menu's order. */
export const PERMISSION_MODULES: PermissionModule[] = [
  {
    id: "schedule",
    title: "Schedule",
    description: "Edit shifts and schedule notes on the organization-wide schedule.",
    icon: "calendar",
    category: "CORE",
    viewKeys: [],
    editKeys: ["canEditShifts", "canEditNotes"],
    alwaysOnView: true,
  },
  {
    id: "recurring-shifts",
    title: "Recurring shifts",
    description: "Manage recurring shift templates and series, and apply them to date ranges.",
    icon: "repeat",
    category: "CORE",
    viewKeys: ["canViewRecurringShifts"],
    editKeys: ["canManageRecurringShifts", "canApplyRecurringSchedule", "canManageShiftSeries"],
    note: "Applying to the grid and creating series also need Schedule: Edit.",
  },
  {
    id: "publish",
    title: "Publish schedule",
    description: "Make draft schedule changes live for staff.",
    icon: "send",
    category: "CORE",
    viewKeys: [],
    editKeys: ["canPublishSchedule"],
  },
  {
    id: "shift-requests",
    title: "Shift requests",
    description: "Approve or decline pickup, swap, and call-off requests.",
    icon: "checkCircle",
    category: "CORE",
    viewKeys: [],
    editKeys: ["canApproveShiftRequests"],
    viewIncludedWith: ["canApproveShiftRequests", "canManageEmployees", "canEditShifts"],
    note: "Seeing everyone's requests comes with Approve, Staff: Edit, or Schedule: Edit.",
  },
  {
    id: "staff",
    title: "Staff",
    description: (labels) =>
      `See staff profiles, contact details, and ${inSentence(labels.certificationLabel)}. With Edit, they can also add people, invite them as Users, and change their status.`,
    icon: "users",
    category: "CORE",
    viewKeys: ["canViewEmployeeDetails"],
    editKeys: ["canManageEmployees"],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    description: "View analytics and statistics.",
    icon: "pieChart",
    category: "INSIGHTS",
    viewKeys: ["canViewDashboardAnalytics"],
    editKeys: [],
  },
  {
    id: "reports",
    title: "Reports",
    description: "View staff hours, staff activity, and shift category reports, and export them.",
    icon: "fileText",
    category: "INSIGHTS",
    viewKeys: ["canViewReports"],
    editKeys: [],
  },
  {
    id: "departments-labels",
    title: "Departments & labels",
    description: (labels) =>
      `Manage departments and ${inSentence(labels.focusAreaLabel)}, plus the ${inSentence(labels.roleLabel)}, ${inSentence(labels.certificationLabel)}, and terminology labels.`,
    icon: "tag",
    category: "SETTINGS",
    viewKeys: ["canViewFocusAreas", "canViewOrgLabels"],
    editKeys: ["canManageFocusAreas", "canManageOrgLabels"],
  },
  {
    id: "scheduling-config",
    title: "Shifts, jobs & schedule notes",
    description: "Manage shift codes, jobs, absence types, and schedule note types.",
    icon: "settings",
    category: "SETTINGS",
    viewKeys: ["canViewScheduleDefinitions", "canViewIndicatorTypes"],
    editKeys: ["canManageScheduleDefinitions", "canManageIndicatorTypes"],
  },
  {
    id: "coverage",
    title: "Coverage",
    description: "Set staffing minimums and coverage targets.",
    icon: "barChart",
    category: "SETTINGS",
    viewKeys: ["canViewCoverageRequirements"],
    editKeys: ["canManageCoverageRequirements"],
  },
];

const ALWAYS_ON_KEYS = new Set<PermissionKey>(["canViewSchedule", "canViewStaff"]);

/** Never delegatable: authz forces these off for admins whatever is stored. */
const SUPER_ADMIN_ONLY_KEYS = new Set<PermissionKey>(["canManageOrgSettings"]);

export const CONFIGURABLE_PERMISSION_KEYS: PermissionKey[] = PERMISSION_MODULES.flatMap((m) => [
  ...m.viewKeys,
  ...m.editKeys,
]).filter((k) => !ALWAYS_ON_KEYS.has(k) && !SUPER_ADMIN_ONLY_KEYS.has(k));

/**
 * The set an editor starts from. Same base the resolver uses, so a key the
 * stored set never mentions shows the access the admin actually has; starting
 * from all-off would have a save of any other switch silently revoke it.
 */
export function buildInitialPermissions(
  initialPermissions: Partial<AdminPermissions> | null | undefined,
): AdminPermissions {
  const initial: AdminPermissions = {
    ...ADMIN_DEFAULT_PERMS,
    ...(initialPermissions ?? {}),
    canViewSchedule: true,
    canViewStaff: true,
  };
  for (const key of SUPER_ADMIN_ONLY_KEYS) {
    initial[key] = false;
  }
  return initial;
}

/**
 * `base` with only the switches an editor shows taken from `requested`; the
 * always-on and Super Admin-only keys keep their fixed values whatever is sent.
 */
export function applyConfigurablePermissions(
  base: Partial<AdminPermissions> | null | undefined,
  requested: Partial<Record<string, boolean>>,
): AdminPermissions {
  const next = buildInitialPermissions(base);
  for (const key of CONFIGURABLE_PERMISSION_KEYS) {
    const value = requested[key];
    if (typeof value === "boolean") next[key] = value;
  }
  return next;
}

/**
 * Whether `next` turns on a switch `previous` left off (F-249): granting
 * authority, which needs fresh proof, as turning switches off does not.
 * Both sides are read as an editor would, so a key a stored set never
 * mentions counts as its default rather than as off.
 */
export function grantsAdminPermission(
  previous: Partial<AdminPermissions> | null | undefined,
  next: Partial<AdminPermissions> | null | undefined,
): boolean {
  const before = buildInitialPermissions(previous);
  const after = buildInitialPermissions(next);
  return CONFIGURABLE_PERMISSION_KEYS.some((key) => after[key] && !before[key]);
}

export function describePermissionModule(
  mod: PermissionModule,
  labels: PermissionEditorLabels,
): string {
  return typeof mod.description === "function" ? mod.description(labels) : mod.description;
}

function isOn(perms: AdminPermissions, keys: PermissionKey[]): boolean {
  return keys.length > 0 && keys.every((k) => perms[k] === true);
}

/** Rows whose edit level is on and grants the given view key on the server. */
function modulesImplying(viewKey: PermissionKey, perms: AdminPermissions): PermissionModule[] {
  const sources = VIEW_IMPLICATIONS[viewKey] ?? [];
  return PERMISSION_MODULES.filter((m) =>
    m.editKeys.some((k) => sources.includes(k) && perms[k] === true),
  );
}

export type PermissionCellState =
  { kind: "switch"; on: boolean } | { kind: "text"; label: string } | { kind: "empty" };

export function viewCellState(mod: PermissionModule, perms: AdminPermissions): PermissionCellState {
  if (mod.alwaysOnView) return { kind: "text", label: "Always on" };
  if (mod.viewKeys.length > 0) {
    const implied = mod.viewKeys.every((vk) => modulesImplying(vk, perms).length > 0);
    if (implied) return { kind: "text", label: "Included" };
    return { kind: "switch", on: isOn(perms, mod.viewKeys) };
  }
  if (mod.viewIncludedWith) {
    const on = mod.viewIncludedWith.some((k) => perms[k] === true);
    return { kind: "text", label: on ? "Included" : "Off" };
  }
  return { kind: "empty" };
}

export function editCellState(mod: PermissionModule, perms: AdminPermissions): PermissionCellState {
  if (mod.editKeys.length > 0) return { kind: "switch", on: isOn(perms, mod.editKeys) };
  if (mod.viewKeys.length > 0) return { kind: "text", label: "Read only" };
  return { kind: "empty" };
}

/** Why a row's View reads "Included", or null when it doesn't. */
export function impliedViewNote(mod: PermissionModule, perms: AdminPermissions): string | null {
  if (mod.viewKeys.length === 0) return null;
  const sources = new Map<string, PermissionModule>();
  for (const vk of mod.viewKeys) {
    for (const source of modulesImplying(vk, perms)) sources.set(source.id, source);
  }
  if (sources.size === 0) return null;
  if (sources.size === 1 && sources.has(mod.id)) return "Included with Edit.";
  const titles = [...sources.values()].filter((m) => m.id !== mod.id).map((m) => m.title);
  return `Included with ${titles.join(", ")}.`;
}

/**
 * Every note a row shows: what another switch already grants it, then what
 * the row itself needs. Both are shown, since the first used to hide the
 * second ("Included with Edit." over Recurring's need for Schedule: Edit; F-247).
 */
export function permissionModuleNotes(mod: PermissionModule, perms: AdminPermissions): string[] {
  return [impliedViewNote(mod, perms), mod.note ?? null].filter(
    (note, index, notes): note is string => !!note && notes.indexOf(note) === index,
  );
}

/**
 * Flips one level of a row. Edit implies View within a row, so turning Edit on
 * brings View with it; cross-row implications are left to the resolver rather
 * than written into the stored set.
 */
export function togglePermissionModule(
  perms: AdminPermissions,
  mod: PermissionModule,
  direction: "view" | "edit",
): AdminPermissions {
  const keys = direction === "view" ? mod.viewKeys : mod.editKeys;
  const next = { ...perms };
  const newVal = !isOn(perms, keys);
  for (const key of keys) next[key] = newVal;
  if (direction === "edit" && newVal) {
    for (const key of mod.viewKeys) next[key] = true;
  }
  return next;
}

/**
 * Every level the editor shows as on or off, named as the editor names it
 * ("Staff: Edit"): a switch, or a level another switch includes.
 */
export function permissionLevels(perms: AdminPermissions): { label: string; on: boolean }[] {
  const levels: { label: string; on: boolean }[] = [];
  for (const mod of PERMISSION_MODULES) {
    const cells = [
      ["View", viewCellState(mod, perms)],
      ["Edit", editCellState(mod, perms)],
    ] as const;
    for (const [level, state] of cells) {
      const label = `${mod.title}: ${level}`;
      if (state.kind === "switch") levels.push({ label, on: state.on });
      else if (state.kind === "text" && (state.label === "Included" || state.label === "Off")) {
        levels.push({ label, on: state.label === "Included" });
      }
    }
  }
  return levels;
}

/** Counts what the screen shows, one level per switch, rather than the stored keys behind it. */
export function countPermissionLevels(perms: AdminPermissions): { enabled: number; total: number } {
  const levels = permissionLevels(perms);
  return { enabled: levels.filter((level) => level.on).length, total: levels.length };
}
