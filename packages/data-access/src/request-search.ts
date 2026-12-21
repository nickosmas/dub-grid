import {
  parseRequestSearch,
  textHasWordStart,
  type AbsenceNameMask,
  type RequestSearchTerm,
  type ShiftRequestStatus,
} from "@dubgrid/domain";
import type { SupabaseClient } from "@supabase/supabase-js";

interface Named {
  id: number;
  name: string;
}

/** What an organization calls its shifts, jobs, areas and absences, past ones included. */
export interface RequestSearchNames {
  shifts: Array<Named & { focusAreaId: number | null }>;
  jobs: Named[];
  focusAreas: Named[];
  absences: Named[];
}

export async function fetchRequestSearchNames(
  serviceClient: SupabaseClient,
  orgId: string,
): Promise<RequestSearchNames> {
  const read = async (table: string, columns: string) => {
    const { data, error } = await serviceClient.from(table).select(columns).eq("org_id", orgId);
    if (error) throw error;
    return (data ?? []) as unknown as Array<Named & Record<string, unknown>>;
  };
  const [shifts, jobs, focusAreas, absences] = await Promise.all([
    read("shift_categories", "id, name, focus_area_id"),
    read("jobs", "id, name, system_key"),
    read("focus_areas", "id, name"),
    read("absence_types", "id, name"),
  ]);
  return {
    shifts: shifts.map((row) => ({
      id: row.id,
      name: row.name,
      focusAreaId: (row.focus_area_id as number | null) ?? null,
    })),
    // The built-in job is the shift itself, and never named on a request.
    jobs: jobs.filter((row) => row.system_key == null),
    focusAreas,
    absences,
  };
}

export interface RequestSearchInput {
  /** What was typed. */
  search: string;
  /** The reader's day, `YYYY-MM-DD`. */
  today: string;
  names: RequestSearchNames;
  /**
   * Set when the reader doesn't see colleagues' absence names: a search must
   * not tell them what the page hides.
   */
  absenceNames?: { mask: AbsenceNameMask; employeeId: string | null } | null;
}

export interface RequestSearchFilter {
  /** Added to the `shift_requests` select, for the joins the filters read. */
  select: string;
  filters: Array<{ or: string; referencedTable?: string }>;
}

const DECIDED = ["approved", "rejected", "cancelled", "expired"] as const;
// A cell holds up to two worked shifts.
const SEGMENTS = [0, 1];
const SIDES = ["requester", "target"] as const;

/** A word inside a quoted ILIKE pattern: `*` is PostgREST's own wildcard. */
const escapeWord = (word: string) => word.replace(/[*"\\]/g, "").replace(/[%_]/g, "\\\\$&");

const list = (values: ReadonlyArray<string | number>) => `(${values.join(",")})`;

function dayClauses(days: RequestSearchTerm["days"]): string[] {
  const single = days.filter(({ from, to }) => from === to).map(({ from }) => from);
  return SIDES.flatMap((side) => {
    const column = `${side}_shift_date`;
    return [
      ...(single.length > 0 ? [`${column}.in.${list(single)}`] : []),
      ...days
        .filter(({ from, to }) => from !== to)
        .map(({ from, to }) => `and(${column}.gte.${from},${column}.lte.${to})`),
    ];
  });
}

/** Requests whose shift, on either side, holds one of these ids. */
const segmentClauses = (key: "shiftId" | "jobId", ids: readonly number[]) =>
  ids.length === 0
    ? []
    : SIDES.flatMap((side) =>
        SEGMENTS.map((index) => `${side}_state->segments->${index}->>${key}.in.${list(ids)}`),
      );

function absenceClauses(ids: readonly number[], absenceNames: RequestSearchInput["absenceNames"]) {
  if (!absenceNames) return ids.length > 0 ? [`absence_type_id.in.${list(ids)}`] : [];
  const { mask, employeeId } = absenceNames;
  const shown = ids.filter((id) => mask.absenceTypeId(null, id) === id);
  return [
    ...(shown.length > 0 ? [`absence_type_id.in.${list(shown)}`] : []),
    ...(employeeId && ids.length > 0
      ? [`and(absence_type_id.in.${list(ids)},requester_emp_id.eq.${employeeId})`]
      : []),
  ];
}

function factClauses(term: RequestSearchTerm, input: RequestSearchInput): string[] {
  // Only decided requests are paged from the server. One that lapsed before
  // the sweeper marked it is still stored as waiting, and reads as expired.
  const statuses: ShiftRequestStatus[] = DECIDED.filter((status) => term.statuses.includes(status));
  if (statuses.includes("expired")) statuses.push("open", "pending_approval");

  const { word } = term;
  const idsNamed = (rows: readonly Named[]) =>
    word == null ? [] : rows.filter(({ name }) => textHasWordStart(name, word)).map(({ id }) => id);
  const { names } = input;
  const areaIds = idsNamed(names.focusAreas);
  // A request that names no area of its own is in its shift's.
  const areaShiftIds = names.shifts
    .filter(({ focusAreaId }) => focusAreaId != null && areaIds.includes(focusAreaId))
    .map(({ id }) => id);

  return [
    ...(term.types.length > 0 ? [`type.in.${list(term.types)}`] : []),
    ...(statuses.length > 0 ? [`status.in.${list(statuses)}`] : []),
    ...dayClauses(term.days),
    ...segmentClauses("shiftId", [...new Set([...idsNamed(names.shifts), ...areaShiftIds])]),
    ...segmentClauses("jobId", idsNamed(names.jobs)),
    ...(areaIds.length > 0
      ? SIDES.map((side) => `${side}_state->>focusAreaId.in.${list(areaIds)}`)
      : []),
    ...absenceClauses(idsNamed(names.absences), input.absenceNames),
  ];
}

/**
 * A search of decided requests as PostgREST filters, matching what
 * `searchRequests` matches in the apps. Null when nothing was typed; false
 * when no request could fit. People are matched in the join, one per word, so
 * a word that fits hundreds of people sends no list of ids.
 */
export function buildRequestSearchFilter(
  input: RequestSearchInput,
): RequestSearchFilter | false | null {
  const terms = parseRequestSearch(input.search, input.today);
  if (terms.length === 0) return null;

  const joins: string[] = [];
  const filters: RequestSearchFilter["filters"] = [];
  // Words that may be a name must all be the requester's, or all the target's.
  const bySide: Record<(typeof SIDES)[number], string[]> = { requester: [], target: [] };

  for (const [index, term] of terms.entries()) {
    const facts = factClauses(term, input);
    const word = term.word == null ? "" : escapeWord(term.word);
    if (!word) {
      if (facts.length === 0) return false;
      filters.push({ or: facts.join(",") });
      continue;
    }
    const starts = [`${word}%`, `% ${word}%`, `%-${word}%`];
    for (const side of SIDES) {
      const alias = `${side}_match_${index}`;
      joins.push(`${alias}:employees!shift_requests_${side}_emp_id_fkey(id)`);
      filters.push({
        referencedTable: alias,
        or: ["first_name", "last_name"]
          .flatMap((column) => starts.map((start) => `${column}.ilike."${start}"`))
          .join(","),
      });
      bySide[side].push(`or(${[`${alias}.not.is.null`, ...facts].join(",")})`);
    }
  }
  if (joins.length > 0) {
    filters.push({ or: SIDES.map((side) => `and(${bySide[side].join(",")})`).join(",") });
  }
  return { select: joins.map((join) => `,${join}`).join(""), filters };
}

interface OrFilterable {
  or(filters: string, options?: { referencedTable?: string }): this;
}

export function applyRequestSearch<Query extends OrFilterable>(
  query: Query,
  filter: RequestSearchFilter | null,
): Query {
  return (filter?.filters ?? []).reduce(
    (next, { or, referencedTable }) =>
      referencedTable ? next.or(or, { referencedTable }) : next.or(or),
    query,
  );
}
