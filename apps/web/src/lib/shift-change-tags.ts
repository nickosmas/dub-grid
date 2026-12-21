import {
  alignSegmentsToBefore,
  cellStateToChangeDay,
  describeShiftChange,
  getIsoDateInTimeZone,
  unclaimedBeforeIndices,
  type ShiftChangeItem,
  type ShiftChangeItemInput,
  type ShiftChangeResolvers,
} from "@dubgrid/schedule-core";
import type { ScheduleCellState } from "@dubgrid/contracts";
import { approvedRequestOutcome, approvedShiftOutcomes } from "@/lib/approved-request-outcome";
import type { PublishChange } from "@/types";

/** The seven words a change tag can say, the same on every surface. */
export type ShiftTagWord =
  "New" | "Changed" | "Removed" | "Picked up" | "Swapped" | "Given away" | "Called off";

/** The tag's color: green gained, amber changed, red lost, gray given away. */
export type ShiftTagTone = "new" | "modified" | "deleted" | "given";

export interface ShiftTag {
  word: ShiftTagWord;
  tone: ShiftTagTone;
  /** A draft change is outlined and dashed; a published one filled and solid. */
  source: "draft" | "publish";
  /** An approved request moved this shift; its banner says so under the shift. */
  fromRequest: boolean;
}

/** What a changed shift was, shown under it as Changed from. */
export interface ShiftChangedFrom {
  /** The shift as it was, its differing parts marked. Null when only mentoring changed. */
  item: ShiftChangeItem | null;
  /** What the change model leaves out, such as "Mentored". */
  notes: string[];
}

export interface ShiftTagPill {
  tag: ShiftTag | null;
  /** Set only on a Changed shift whose details the viewer may see. */
  changedFrom: ShiftChangedFrom | null;
}

/** A shift or absence that left the day, drawn crossed out where it was. */
export interface ShiftTagGhost {
  item: ShiftChangeItem;
  tag: ShiftTag;
  shiftKey: string | null;
  /** `buildShiftJobPairKey` for a shift, `absence:<id>` for an absence. */
  pairKey: string;
}

export interface ShiftChangeTags {
  /** One per pill: the shifts by position, then an absence beside them; or a whole-day absence. */
  pills: ShiftTagPill[];
  removed: ShiftTagGhost[];
  /** A removal with nothing to draw, when details are hidden from the viewer (item 46f). */
  cellRemoved: ShiftTag | null;
}

export interface ResolveShiftChangeTagsInput {
  date: string;
  resolvers: ShiftChangeResolvers;
  timeZone?: string | null;
  /** What the surface shows: the draft for editors, else the published day. */
  current: ScheduleCellState | null | undefined;
  /** The published day, when the cell has a draft to compare with it. */
  published?: ScheduleCellState | null;
  /** The highlighted publish or approval, merged across the window. */
  publishChange?: PublishChange | null;
  isPastDay?: boolean;
  /**
   * Whether a draft on a day that had nothing says New. The grid says it, to
   * tell unpublished additions from edits; the shift panel doesn't, since
   * there the person is looking at the only thing on the day.
   */
  draftNewOnEmptyDay?: boolean;
  /**
   * The organization's day off absence. It stands for a day not worked, so
   * when something takes its place the new item is the news and the day off
   * draws no ghost; with nothing in its place, its ghost is the only sign.
   */
  dayOffAbsenceTypeId?: number | null;
}

const REQUEST_TONE: Record<Exclude<ShiftTagWord, "New" | "Changed" | "Removed">, ShiftTagTone> = {
  "Picked up": "new",
  Swapped: "modified",
  "Given away": "given",
  "Called off": "deleted",
};

const EDIT_TONE = { New: "new", Changed: "modified", Removed: "deleted" } as const;

function tag(word: ShiftTagWord, source: ShiftTag["source"], fromRequest = false): ShiftTag {
  const tone =
    word === "New" || word === "Changed" || word === "Removed"
      ? EDIT_TONE[word]
      : REQUEST_TONE[word];
  return { word, tone, source, fromRequest };
}

interface SideItem {
  input: ShiftChangeItemInput;
  mentored: boolean;
}

/** A day's items in pill order: shifts by position, then the absence beside them. */
function sideItems(
  state: ScheduleCellState | null | undefined,
  resolvers: ShiftChangeResolvers,
): SideItem[] {
  const day = cellStateToChangeDay(state, resolvers);
  const segments = [...(state?.segments ?? [])].sort((a, b) => a.position - b.position);
  return day.items.map((input, index) => ({
    input,
    mentored: input.kind === "shift" ? (segments[index]?.isMentored ?? false) : false,
  }));
}

function shiftKeyOf(item: SideItem): string | null {
  return item.input.kind === "shift" ? (item.input.shiftKey ?? null) : null;
}

interface Pairing {
  /** For each after item, its before item's index, or null when it arrived. */
  beforeOf: Array<number | null>;
  /** Before items that left. */
  left: number[];
}

/**
 * Shifts pair by lasting key first, then the shared aligner; an absence pairs
 * only with an absence of the same scope. A whole-day absence and a shift are
 * never one thing changed.
 */
function pairSides(before: SideItem[], after: SideItem[]): Pairing {
  const shiftIndexes = (side: SideItem[]) =>
    side.flatMap((item, index) => (item.input.kind === "shift" ? [index] : []));
  const beforeShifts = shiftIndexes(before);
  const afterShifts = shiftIndexes(after);
  const alignment = alignSegmentsToBefore(
    beforeShifts.map((index) => before[index]!),
    afterShifts.map((index) => after[index]!),
    (item) => item.input.key,
    shiftKeyOf,
  );
  const beforeOf: Array<number | null> = after.map(() => null);
  afterShifts.forEach((afterIndex, position) => {
    const matched = alignment[position];
    beforeOf[afterIndex] = matched == null ? null : beforeShifts[matched]!;
  });
  const left = unclaimedBeforeIndices(alignment, beforeShifts.length).map(
    (position) => beforeShifts[position]!,
  );

  const absenceIndex = (side: SideItem[]) =>
    side.findIndex((item) => item.input.kind === "absence");
  const beforeAbsence = absenceIndex(before);
  const afterAbsence = absenceIndex(after);
  const scopeOf = (side: SideItem[], index: number) => {
    const input = side[index]!.input;
    return input.kind === "absence" ? input.scope : null;
  };
  if (
    beforeAbsence !== -1 &&
    afterAbsence !== -1 &&
    scopeOf(before, beforeAbsence) === scopeOf(after, afterAbsence)
  ) {
    beforeOf[afterAbsence] = beforeAbsence;
  } else if (beforeAbsence !== -1) {
    left.push(beforeAbsence);
  }
  return { beforeOf, left };
}

function describeOne(
  input: ShiftChangeItemInput,
  args: Pick<ResolveShiftChangeTagsInput, "date" | "timeZone">,
): ShiftChangeItem {
  const change = describeShiftChange(
    { items: [] },
    { items: [input] },
    { date: args.date, timeZone: args.timeZone },
  );
  return change.after.items[0]!;
}

interface SourceDiff {
  /** By after-item index. */
  after: Array<{ tag: ShiftTag; changedFrom: ShiftChangedFrom | null } | null>;
  afterItems: SideItem[];
  removed: ShiftTagGhost[];
}

function diffSides(
  before: SideItem[],
  after: SideItem[],
  source: ShiftTag["source"],
  args: Pick<ResolveShiftChangeTagsInput, "date" | "timeZone">,
): SourceDiff {
  const { beforeOf, left } = pairSides(before, after);
  const tags = after.map((item, index) => {
    const beforeIndex = beforeOf[index];
    if (beforeIndex == null) return { tag: tag("New", source), changedFrom: null };
    const was = before[beforeIndex]!;
    const change = describeShiftChange(
      { items: [was.input] },
      { items: [item.input] },
      { date: args.date, timeZone: args.timeZone },
    );
    const notes =
      was.mentored !== item.mentored ? [was.mentored ? "Mentored" : "Not mentored"] : [];
    // Two definitions can read alike, so the pair itself counts too.
    const samePair = was.input.key === item.input.key;
    if (change.kind === "none" && samePair && notes.length === 0) return null;
    return {
      tag: tag("Changed", source),
      changedFrom: {
        item:
          change.kind !== "none"
            ? change.before.items[0]!
            : samePair
              ? null
              : describeOne(was.input, args),
        notes,
      },
    };
  });
  return {
    after: tags,
    afterItems: after,
    removed: left.map((index) => ({
      item: describeOne(before[index]!.input, args),
      tag: tag("Removed", source),
      shiftKey: shiftKeyOf(before[index]!),
      pairKey: before[index]!.input.key,
    })),
  };
}

function isEmpty(state: ScheduleCellState | null | undefined): boolean {
  return !state || state.kind === "deleted";
}

function isMeaningful(change: PublishChange | null | undefined): change is PublishChange {
  return !!change && !(change.kind === "new" && change.isNewAddition === false);
}

/**
 * Where each of a source's after items sits among the current pills. An
 * absence goes on an absence of the same scope. A shift goes on the pill with
 * its lasting key; without one, on a pill with the same shift and job, then on
 * the pill in its place among the shifts. A pill with a different lasting key
 * is a different shift and never takes another's tag.
 */
function mapToPills(sourceItems: SideItem[], pills: SideItem[]): Array<number | null> {
  const used = new Set<number>();
  const shiftOrder = (side: SideItem[]) =>
    side.flatMap((item, index) => (item.input.kind === "shift" ? [index] : []));
  const pillShifts = shiftOrder(pills);
  const sourceShifts = shiftOrder(sourceItems);
  const free = (index: number) => !used.has(index);
  const compatible = (item: SideItem, pill: SideItem) => {
    const key = shiftKeyOf(item);
    const pillKey = shiftKeyOf(pill);
    return !key || !pillKey || key === pillKey;
  };
  // Exact matches first, for every item, so a guess by place never takes a
  // pill that another item matches exactly.
  const exact = (item: SideItem): number => {
    const input = item.input;
    if (input.kind === "absence") {
      return pills.findIndex(
        (pill, pillIndex) =>
          free(pillIndex) && pill.input.kind === "absence" && pill.input.scope === input.scope,
      );
    }
    const key = shiftKeyOf(item);
    if (key) {
      const byKey = pills.findIndex(
        (pill, pillIndex) => free(pillIndex) && shiftKeyOf(pill) === key,
      );
      if (byKey !== -1) return byKey;
    }
    return (
      pillShifts.find(
        (pillIndex) =>
          free(pillIndex) &&
          pills[pillIndex]!.input.key === input.key &&
          compatible(item, pills[pillIndex]!),
      ) ?? -1
    );
  };
  const placement: Array<number | null> = sourceItems.map((item) => {
    const match = exact(item);
    if (match === -1) return null;
    used.add(match);
    return match;
  });
  sourceItems.forEach((item, index) => {
    if (placement[index] != null || item.input.kind !== "shift") return;
    const candidate = pillShifts[sourceShifts.indexOf(index)];
    if (candidate != null && free(candidate) && compatible(item, pills[candidate]!)) {
      placement[index] = candidate;
      used.add(candidate);
    }
  });
  return placement;
}

function requestTags(
  change: PublishChange,
  diff: SourceDiff,
): { pill: Map<number, ShiftTag>; ghost: Map<number, ShiftTag> } {
  const pill = new Map<number, ShiftTag>();
  const ghost = new Map<number, ShiftTag>();
  if (!change.approvedRequest) return { pill, ghost };
  // An approval with no per-shift records falls back to the day's word.
  const outcomes = approvedShiftOutcomes(change);
  const byKey = outcomes && outcomes.size > 0 ? outcomes : null;
  const dayWord = approvedRequestOutcome(change, () => null)?.label ?? null;
  diff.afterItems.forEach((item, index) => {
    if (!diff.after[index]) return;
    const key = shiftKeyOf(item);
    const word = byKey ? (key ? byKey.get(key)?.label : undefined) : dayWord;
    if (word) pill.set(index, tag(word, "publish", true));
  });
  diff.removed.forEach((removed, index) => {
    const word = byKey
      ? removed.shiftKey
        ? byKey.get(removed.shiftKey)?.label
        : undefined
      : dayWord;
    if (word) ghost.set(index, tag(word, "publish", true));
  });
  return { pill, ghost };
}

/**
 * Each shift's change tag, from the draft and the highlighted publish, so the
 * grid, hover card and shift panel say the same word on the same shift. A tag
 * belongs to the shift it changed, paired by its lasting key; a shift that
 * left is a ghost, never a tag on the shift beside it. The draft outranks a
 * published change on the same shift, and days before today keep no New.
 */
export function resolveShiftChangeTags(input: ResolveShiftChangeTagsInput): ShiftChangeTags {
  const args = { date: input.date, timeZone: input.timeZone };
  const pills = sideItems(input.current, input.resolvers);
  const result: ShiftChangeTags = {
    pills: pills.map(() => ({ tag: null, changedFrom: null })),
    removed: [],
    cellRemoved: null,
  };

  const change = isMeaningful(input.publishChange) ? input.publishChange : null;
  if (change) applyPublish(result, change, pills, input, args);

  if (input.published !== undefined) {
    const publishedItems = sideItems(input.published, input.resolvers);
    const draft = diffSides(publishedItems, pills, "draft", args);
    const addsToDay = publishedItems.length > 0 || (input.draftNewOnEmptyDay ?? true);
    draft.after.forEach((entry, index) => {
      if (entry && (addsToDay || entry.tag.word !== "New")) result.pills[index] = entry;
    });
    const sameGhost = (left: ShiftTagGhost, right: ShiftTagGhost) =>
      left.shiftKey || right.shiftKey
        ? left.shiftKey === right.shiftKey
        : left.pairKey === right.pairKey;
    result.removed = [
      ...result.removed.filter((ghost) => !draft.removed.some((other) => sameGhost(ghost, other))),
      ...draft.removed,
    ];
  }
  const dayOff = input.dayOffAbsenceTypeId;
  if (dayOff != null && pills.length > 0) {
    result.removed = result.removed.filter((ghost) => ghost.pairKey !== `absence:${dayOff}`);
  }
  return result;
}

/**
 * Whether a published New means nothing: its day had already passed when it
 * was published. A day that has passed since keeps the New its publish gave
 * it, so Highlight changes shows everything the publish it counts did.
 */
/** Whether a cell's tags hold a published change, the kind Highlight changes marks. */
export function cellMarksPublishChange(tags: ShiftChangeTags | null): boolean {
  if (!tags) return false;
  return (
    tags.pills.some((pill) => pill.tag?.source === "publish") ||
    tags.removed.some((ghost) => ghost.tag.source === "publish") ||
    tags.cellRemoved?.source === "publish"
  );
}

export function publishedNewIsStale(args: {
  date: string;
  isPastDay: boolean;
  publishedAt?: string | null;
  timeZone?: string | null;
}): boolean {
  if (!args.isPastDay) return false;
  if (!args.publishedAt) return true;
  return args.date < getIsoDateInTimeZone(new Date(args.publishedAt), args.timeZone);
}

function applyPublish(
  result: ShiftChangeTags,
  change: PublishChange,
  pills: SideItem[],
  input: ResolveShiftChangeTagsInput,
  args: Pick<ResolveShiftChangeTagsInput, "date" | "timeZone">,
): void {
  const past = publishedNewIsStale({
    date: input.date,
    isPastDay: input.isPastDay ?? false,
    publishedAt: "publishedAt" in change ? String(change.publishedAt) : null,
    timeZone: input.timeZone,
  });
  const keep = (shiftTag: ShiftTag) => !(past && shiftTag.tone === "new");

  if (change.detailsHidden) {
    if (change.kind === "deleted") {
      if (pills.length === 0) result.cellRemoved = tag("Removed", "publish");
      return;
    }
    const hidden = tag(change.kind === "new" ? "New" : "Changed", "publish");
    if (!keep(hidden)) return;
    result.pills = pills.map((_, index) =>
      change.kind === "new" || index === 0
        ? { tag: hidden, changedFrom: null }
        : { tag: null, changedFrom: null },
    );
    return;
  }

  const before = isEmpty(change.fromState) ? [] : sideItems(change.fromState, input.resolvers);
  const after = isEmpty(change.toState) ? [] : sideItems(change.toState, input.resolvers);
  const diff = diffSides(before, after, "publish", args);
  const requests = requestTags(change, diff);
  const placement = mapToPills(after, pills);
  diff.after.forEach((entry, index) => {
    const pillIndex = placement[index];
    if (!entry || pillIndex == null) return;
    const requestTag = requests.pill.get(index);
    const shown = requestTag
      ? { tag: requestTag, changedFrom: null }
      : { tag: entry.tag, changedFrom: entry.changedFrom };
    if (keep(shown.tag)) result.pills[pillIndex] = shown;
  });
  // A shift the day still shows (a draft put it back) is not drawn as gone.
  // Without a lasting key, it is back only when the day holds more of that
  // shift than the publish left, so losing one of two alike still shows.
  const count = (side: SideItem[], pairKey: string) =>
    side.filter((item) => item.input.key === pairKey).length;
  const onDay = (ghost: ShiftTagGhost) =>
    ghost.shiftKey
      ? pills.some((pill) => shiftKeyOf(pill) === ghost.shiftKey)
      : count(pills, ghost.pairKey) > count(after, ghost.pairKey);
  result.removed = diff.removed.flatMap((ghost, index) => {
    const shown = { ...ghost, tag: requests.ghost.get(index) ?? ghost.tag };
    return keep(shown.tag) && !onDay(shown) ? [shown] : [];
  });
}

type LegacySegment = {
  shiftId: number | null;
  jobId: number;
  position?: number;
  isMentored?: boolean;
  shiftKey?: string | null;
};

function legacySide(args: {
  ids: number[] | undefined;
  segments: LegacySegment[] | undefined;
  absenceTypeId: number | null | undefined;
  restOfDayAbsenceTypeId: number | null | undefined;
  customStart: string | null | undefined;
  customEnd: string | null | undefined;
  segmentOf: (assignmentId: number) => { shiftId: number | null; jobId: number } | null;
}): ScheduleCellState | null {
  const base = { seriesId: null, fromRecurring: false } as const;
  if (args.absenceTypeId != null) {
    return {
      ...base,
      kind: "absence",
      segments: [],
      absenceTypeId: args.absenceTypeId,
      customStartTime: null,
      customEndTime: null,
    };
  }
  const segments: LegacySegment[] =
    args.segments &&
    args.segments.length > 0 &&
    args.segments.every((segment) => segment.jobId != null)
      ? args.segments
      : (args.ids ?? []).flatMap((id) => {
          const segment = args.segmentOf(id);
          return segment ? [segment] : [];
        });
  if (segments.length === 0) return null;
  return {
    ...base,
    kind: "worked",
    segments: segments.map((segment, index) => ({
      shiftId: segment.shiftId,
      jobId: segment.jobId,
      position: segment.position ?? index,
      isMentored: segment.isMentored ?? false,
      ...(segment.shiftKey ? { shiftKey: segment.shiftKey } : {}),
    })),
    absenceTypeId: args.restOfDayAbsenceTypeId ?? null,
    customStartTime: args.customStart ?? null,
    customEndTime: args.customEnd ?? null,
  };
}

/**
 * A publish change with its stored states, rebuilt from the older id fields
 * where a change was recorded without them.
 */
export function withPublishStates<T extends PublishChange>(
  change: T,
  segmentOf: (assignmentId: number) => { shiftId: number | null; jobId: number } | null,
): T {
  const fromMissing = change.kind !== "new" && !change.fromState;
  const toMissing = change.kind !== "deleted" && !change.toState;
  if (!fromMissing && !toMissing) return change;
  return {
    ...change,
    fromState: fromMissing
      ? legacySide({
          ids: change.from,
          segments: change.fromSegments,
          absenceTypeId: change.fromAbsenceTypeId,
          restOfDayAbsenceTypeId: change.fromRestOfDayAbsenceTypeId,
          customStart: change.fromCustomStart,
          customEnd: change.fromCustomEnd,
          segmentOf,
        })
      : change.fromState,
    toState: toMissing
      ? legacySide({
          ids: change.to,
          segments: change.toSegments,
          absenceTypeId: change.toAbsenceTypeId,
          restOfDayAbsenceTypeId: change.toRestOfDayAbsenceTypeId,
          customStart: change.toCustomStart,
          customEnd: change.toCustomEnd,
          segmentOf,
        })
      : change.toState,
  };
}

/** A tag's plain detail for a tooltip: what a changed shift was. */
export function shiftTagDetail(pill: ShiftTagPill | null | undefined): string | undefined {
  const tag = pill?.tag;
  if (!tag) return undefined;
  if (tag.word !== "Changed") return tag.word;
  const from = pill.changedFrom;
  if (!from) return "Changed";
  const mentoring = from.notes.map((note) =>
    note === "Mentored" ? "No longer mentored." : "Marked mentored.",
  );
  return [from.item ? `Was ${from.item.plain}.` : null, ...mentoring].filter(Boolean).join(" ");
}
