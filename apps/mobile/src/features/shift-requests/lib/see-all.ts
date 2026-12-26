import type {
  MobileOpenShift,
  MobileShiftRequest,
  ResolvedSchedulePresentation,
} from "@dubgrid/contracts";
import {
  countRequestsBy,
  filterRequests,
  groupWaitingByPeriod,
  type RequestFilters,
  type RequestPeriodGroup,
  type SectionableRequest,
  type ShiftRequestType,
} from "@dubgrid/domain";

export type SeeAllItem =
  | { kind: "request"; request: MobileShiftRequest }
  | { kind: "open_shift"; openShift: MobileOpenShift };

/** A See all page's item, in the shape the shared section rules read. */
export type SeeAllRow = SectionableRequest & {
  item: SeeAllItem;
  focusAreaIds: number[];
  /** The shifts, jobs, areas and absence it shows, for the search. */
  names: string[];
};

export interface SeeAllChoice<K> {
  key: K;
  label: string;
  count: number;
}

export interface SeeAllView {
  /** Every item the filters keep, soonest shift first. */
  matches: SeeAllRow[];
  /** The loaded part of `matches` under Today, Tomorrow and on, each counting all of `matches`. */
  periods: RequestPeriodGroup<SeeAllRow>[];
  shown: number;
  types: SeeAllChoice<ShiftRequestType>[];
  focusAreas: SeeAllChoice<number>[];
  people: SeeAllPerson[];
}

export type SeeAllPerson = SeeAllChoice<string> & { avatarColor: number | null };

const TYPE_LABELS: Array<[ShiftRequestType, string]> = [
  ["calloff", "Call-offs"],
  ["swap", "Swaps"],
  ["pickup", "Pickups"],
];

const isNumber = (value: number | null | undefined): value is number => typeof value === "number";

function shiftNames(presentation: ResolvedSchedulePresentation | null | undefined): string[] {
  if (!presentation) return [];
  const segments = presentation.segments ?? [];
  return [
    // What a request calls its shift when no segment names one.
    presentation.shiftName ?? presentation.label,
    presentation.displayFocusAreaName,
    presentation.focusAreaName,
    ...segments.flatMap((segment) => [
      segment.shiftName,
      segment.jobName,
      segment.displayFocusAreaName,
    ]),
  ].filter((name): name is string => Boolean(name));
}

/**
 * An open shift no one asked for is a pickup on its day, with nobody on
 * either side, so the shared filters and sections treat it like the rest.
 */
export function toSeeAllRow(
  item: SeeAllItem,
  absenceNameOf?: (request: MobileShiftRequest) => string | null,
): SeeAllRow {
  if (item.kind === "open_shift") {
    const { openShift } = item;
    return {
      id: openShift.id,
      type: "pickup",
      status: "open",
      requesterEmpId: "",
      requesterName: "",
      requesterShiftDate: openShift.date,
      targetEmpId: null,
      targetName: null,
      targetShiftDate: null,
      requesterPresentation: openShift.presentation,
      createdAt: "",
      item,
      focusAreaIds: [openShift.focusAreaId],
      names: shiftNames(openShift.presentation),
    };
  }
  const { request } = item;
  const absenceName = absenceNameOf?.(request);
  return {
    id: request.id,
    type: request.type,
    status: request.status,
    requesterEmpId: request.requesterEmpId,
    requesterName: request.requesterName,
    requesterShiftDate: request.requesterShiftDate,
    targetEmpId: request.targetEmpId,
    targetName: request.targetName,
    targetShiftDate: request.targetShiftDate,
    parentRequestId: request.parentRequestId,
    volunteered: request.volunteered,
    requesterPresentation: request.requesterPresentation,
    targetPresentation: request.targetPresentation,
    createdAt: request.createdAt,
    item,
    focusAreaIds: [
      request.requesterPresentation?.focusAreaId,
      request.targetPresentation?.focusAreaId,
    ].filter(isNumber),
    names: [
      ...shiftNames(request.requesterPresentation),
      ...shiftNames(request.targetPresentation),
      ...(absenceName ? [absenceName] : []),
    ],
  };
}

const focusAreasOf = (row: SeeAllRow) => row.focusAreaIds;

function choices<K>(
  counts: Map<K, number>,
  selected: readonly K[] | undefined,
  labelOf: (key: K) => string | null,
): SeeAllChoice<K>[] {
  const keys = new Set<K>([...counts.keys(), ...(selected ?? [])]);
  return [...keys].flatMap((key) => {
    const label = labelOf(key);
    return label ? [{ key, label, count: counts.get(key) ?? 0 }] : [];
  });
}

/**
 * A See all page: the filtered list under its sections, and each filter's
 * choices counted against the other filters, so a count says what ticking
 * it would show.
 */
export function buildSeeAllView(
  rows: readonly SeeAllRow[],
  filters: RequestFilters,
  shownCount: number,
  focusAreaNames: ReadonlyMap<number, string>,
  todayDate: string,
): SeeAllView {
  const matches = filterRequests(rows, filters, focusAreasOf);
  const shown = matches.slice(0, shownCount);

  const typeCounts = countRequestsBy(
    filterRequests(rows, { ...filters, types: [] }, focusAreasOf),
    (row) => [row.type],
  );
  const areaCounts = countRequestsBy(
    filterRequests(rows, { ...filters, focusAreaIds: [] }, focusAreasOf),
    focusAreasOf,
  );
  const peopleRows = filterRequests(rows, { ...filters, people: [] }, focusAreasOf);
  const peopleCounts = countRequestsBy(peopleRows, (row) => [
    row.requesterEmpId || null,
    row.targetEmpId,
  ]);
  const faces = new Map<string, { name: string; avatarColor: number | null }>();
  for (const { item } of rows) {
    if (item.kind !== "request") continue;
    const { request } = item;
    faces.set(request.requesterEmpId, {
      name: request.requesterName,
      avatarColor: request.requesterAvatarColor ?? null,
    });
    if (request.targetEmpId && request.targetName) {
      faces.set(request.targetEmpId, {
        name: request.targetName,
        avatarColor: request.targetAvatarColor ?? null,
      });
    }
  }

  return {
    matches,
    periods: groupWaitingByPeriod(shown, matches, todayDate),
    shown: shown.length,
    types: TYPE_LABELS.flatMap(([key, label]) =>
      typeCounts.has(key) || filters.types?.includes(key)
        ? [{ key, label, count: typeCounts.get(key) ?? 0 }]
        : [],
    ),
    focusAreas: choices(
      areaCounts,
      filters.focusAreaIds,
      (id) => focusAreaNames.get(id) ?? null,
    ).sort((a, b) => a.label.localeCompare(b.label)),
    people: choices(peopleCounts, filters.people, (id) => faces.get(id)?.name ?? null)
      .map((choice) => ({ ...choice, avatarColor: faces.get(choice.key)?.avatarColor ?? null }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}

/** A filter with one choice splits nothing, so it shows from two, or once one is ticked. */
export function hasFilterChoice(
  options: readonly unknown[],
  selected: readonly unknown[] | undefined,
): boolean {
  return options.length > 1 || (selected?.length ?? 0) > 0;
}

/** Whether a page's list has anything to filter by, whatever is searched. */
export function offersFilters(
  rows: readonly SeeAllRow[],
  filters: RequestFilters,
  focusAreaNames: ReadonlyMap<number, string>,
): boolean {
  if (countActiveFilters(filters) > 0) return true;
  const { types, focusAreas, people } = buildSeeAllView(rows, {}, 0, focusAreaNames, "");
  return [types, focusAreas, people].some((options) => hasFilterChoice(options, undefined));
}

/** How many filters are on, for the Filter button. */
export function countActiveFilters(filters: RequestFilters): number {
  return [filters.types, filters.focusAreaIds, filters.people].filter((list) => list?.length)
    .length;
}
