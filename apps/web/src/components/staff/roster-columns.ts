/**
 * The People tables' columns. Each is as wide as what it usually holds.
 * Certifications and roles are as wide as the names this organization's staff
 * hold, and get that room before areas do, which show one name and a count of
 * the rest. What is left over is shared out equally, so the gaps between
 * columns match. Widths use `cqi`, so the table's scroller is a container.
 */
export type RosterColumn =
  | "select"
  | "id"
  | "name"
  | "status"
  | "employment"
  | "teams"
  | "areas"
  | "certification"
  | "roles"
  | "access"
  | "joined";

/** The first and last columns include the table's own side padding. */
const CONTENT_WIDTH: Record<Exclude<RosterColumn, "certification" | "roles">, number> = {
  select: 26,
  id: 42,
  name: 190,
  status: 110,
  employment: 76,
  teams: 130,
  areas: 285,
  access: 132,
  joined: 88,
};
/** The average width of a letter in a cell, a little over so a name is never cut by the estimate. */
const LETTER_WIDTH = 6.3;
/** Wide enough for the columns' own headings, and for a long name but not any name. */
const NAMES_WIDTH = { min: 86, max: 240 };
/** Roles give way next: several become one name and a count. */
const TIGHT_ROLES_WIDTH = 94;
/** The cells' own padding, which is the gap when there is no room to spare. */
const MIN_GAP = 16;
/** Areas give way first. */
const MIN_AREAS_WIDTH = 117;

/** What the two name columns say in each row, as the table shows it. */
export interface RosterNames {
  certification: readonly string[];
  roles: readonly string[];
}

export interface RosterLayout {
  /** The width of a column, or none for the one that takes what is left. */
  width: (column: RosterColumn) => string | undefined;
  /** Below this the table scrolls sideways. */
  minWidth: number;
  /** The same columns for a list drawn as a grid. */
  gridTemplate: string;
}

function widthOfLongest(names: readonly string[]): number {
  const longest = names.reduce((length, name) => Math.max(length, name.length), 0);
  return Math.min(NAMES_WIDTH.max, Math.max(NAMES_WIDTH.min, Math.ceil(longest * LETTER_WIDTH)));
}

export function getRosterLayout(
  columns: readonly RosterColumn[],
  names: RosterNames,
): RosterLayout {
  const content: Record<RosterColumn, number> = {
    ...CONTENT_WIDTH,
    certification: widthOfLongest(names.certification),
    roles: widthOfLongest(names.roles),
  };
  const tightest = {
    ...content,
    areas: MIN_AREAS_WIDTH,
    roles: Math.min(content.roles, TIGHT_ROLES_WIDTH),
  };
  const sum = (widths: Record<RosterColumn, number>) =>
    columns.reduce((total, column) => total + widths[column], 0);
  const minWidth = sum(tightest) + MIN_GAP * columns.length;
  const gap = `max(${MIN_GAP}px, (100cqi - ${sum(content)}px) / ${columns.length})`;
  const width = (column: RosterColumn) => {
    if (column === "areas") return undefined;
    const spare = content[column] - tightest[column];
    const grow = spare > 0 ? ` + clamp(0px, 100cqi - ${minWidth}px, ${spare}px)` : "";
    return `calc(${tightest[column]}px + ${gap}${grow})`;
  };
  return {
    width,
    minWidth,
    gridTemplate: columns.map((column) => width(column) ?? "minmax(0, 1fr)").join(" "),
  };
}
