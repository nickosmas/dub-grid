/**
 * The People tables' columns. Each is as wide as what it usually holds, and
 * the room left over is shared out equally, so the gaps between columns match
 * at every width. Names spelled out get theirs first. Widths use `cqi`, so the table's scroller is a container.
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
const CONTENT_WIDTH: Record<RosterColumn, number> = {
  select: 26,
  id: 42,
  name: 190,
  status: 110,
  employment: 76,
  teams: 130,
  areas: 285,
  certification: 84,
  roles: 86,
  access: 132,
  joined: 93,
};
/** Certifications and roles spelled out, not as codes. */
const FULL_NAME_WIDTH: Partial<Record<RosterColumn, number>> = { certification: 170, roles: 150 };
/** How much more a spelled-out column takes, before the gaps grow, to show a long name whole. */
const FULL_NAME_ROOM = 88;
/** The cells' own padding, which is the gap when there is no room to spare. */
const MIN_GAP = 16;
/** Areas give way first: they show one name and a count of the rest. */
const MIN_AREAS_WIDTH = 117;

export interface RosterLayout {
  /** The width of a column, or none for the one that takes what is left. */
  width: (column: RosterColumn) => string | undefined;
  /** Below this the table scrolls sideways. */
  minWidth: number;
  /** The same columns for a list drawn as a grid. */
  gridTemplate: string;
}

export function getRosterLayout(
  columns: readonly RosterColumn[],
  { usesCodes }: { usesCodes: boolean },
): RosterLayout {
  const content = (column: RosterColumn) =>
    (usesCodes ? undefined : FULL_NAME_WIDTH[column]) ?? CONTENT_WIDTH[column];
  const total = columns.reduce((sum, column) => sum + content(column), 0);
  const growing = columns.filter((column) => !usesCodes && FULL_NAME_WIDTH[column] != null);
  const gap = `max(${MIN_GAP}px, (100cqi - ${total + growing.length * FULL_NAME_ROOM}px) / ${columns.length})`;
  const grow = `clamp(0px, (100cqi - ${total + MIN_GAP * columns.length}px) / ${growing.length}, ${FULL_NAME_ROOM}px)`;
  const width = (column: RosterColumn) => {
    if (column === "areas") return undefined;
    const base = `${content(column)}px + ${gap}`;
    return growing.includes(column) ? `calc(${base} + ${grow})` : `calc(${base})`;
  };
  return {
    width,
    minWidth: total - content("areas") + MIN_AREAS_WIDTH + MIN_GAP * columns.length,
    gridTemplate: columns.map((column) => width(column) ?? "minmax(0, 1fr)").join(" "),
  };
}
