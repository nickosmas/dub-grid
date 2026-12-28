export type SortDirection = "asc" | "desc";
export type SortValue = string | number | null;

export interface TableView<T, V extends string = string> {
  value: V;
  label: string;
  /** Left out for the view that shows everything. */
  match?: (row: T) => boolean;
}

export interface TableFilter<T> {
  id: string;
  label: string;
  options: { value: string; label: string }[];
  /** What a row answers this filter with. */
  read: (row: T) => readonly string[];
}

/** Every filter with a choice must be met; within one, any ticked choice will do. */
export function filterRows<T>(
  rows: readonly T[],
  {
    term = "",
    searchOf,
    filters = [],
    chosen = {},
  }: {
    term?: string;
    searchOf?: (row: T) => readonly (string | null | undefined)[];
    filters?: readonly TableFilter<T>[];
    chosen?: Record<string, readonly string[]>;
  },
): T[] {
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const active = filters.filter((filter) => (chosen[filter.id]?.length ?? 0) > 0);
  return rows.filter((row) => {
    if (words.length > 0 && searchOf) {
      const text = searchOf(row).filter(Boolean).join(" ").toLowerCase();
      if (!words.every((word) => text.includes(word))) return false;
    }
    return active.every((filter) =>
      filter.read(row).some((value) => chosen[filter.id]!.includes(value)),
    );
  });
}

/** Rows with nothing to compare stay last, whichever way the column runs. */
export function sortRows<T>(
  rows: readonly T[],
  read: (row: T) => SortValue,
  direction: SortDirection,
): T[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = read(left);
    const b = read(right);
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    return typeof a === "string" && typeof b === "string"
      ? sign * a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })
      : sign * (Number(a) - Number(b));
  });
}
