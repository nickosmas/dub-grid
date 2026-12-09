import {
  alignSegmentsToBefore,
  cellStateToChangeDay,
  describeShiftChange,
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
    if (change.kind === "none" && notes.length === 0) return null;
    return {
      tag: tag("Changed", source),
      changedFrom: { item: change.kind === "none" ? null : change.before.items[0]!, notes },
    };
  });
  return {
    after: tags,
    afterItems: after,
    removed: left.map((index) => ({
      item: describeOne(before[index]!.input, args),
      tag: tag("Removed", source),
      shiftKey: shiftKeyOf(before[index]!),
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
 * Where each of a source's after items sits among the current pills: by
 * lasting key, else by its place among the shifts; an absence on the absence.
 */
function mapToPills(sourceItems: SideItem[], pills: SideItem[]): Array<number | null> {
  const used = new Set<number>();
  const shiftOrder = (side: SideItem[]) =>
    side.flatMap((item, index) => (item.input.kind === "shift" ? [index] : []));
  const pillShifts = shiftOrder(pills);
  const sourceShifts = shiftOrder(sourceItems);
  return sourceItems.map((item, index) => {
    const key = shiftKeyOf(item);
    let match = -1;
    if (item.input.kind === "absence") {
      match = pills.findIndex((pill) => pill.input.kind === "absence");
    } else if (key) {
      match = pills.findIndex((pill) => shiftKeyOf(pill) === key);
    }
    if (match === -1 && item.input.kind === "shift") {
      const position = sourceShifts.indexOf(index);
      const candidate = pillShifts[position];
      if (candidate != null && (!key || !shiftKeyOf(pills[candidate]!))) match = candidate;
    }
    if (match === -1 || used.has(match)) return null;
    used.add(match);
    return match;
  });
}

function requestTags(
  change: PublishChange,
  diff: SourceDiff,
): { pill: Map<number, ShiftTag>; ghost: Map<number, ShiftTag> } {
  const pill = new Map<number, ShiftTag>();
  const ghost = new Map<number, ShiftTag>();
  if (!change.approvedRequest) return { pill, ghost };
  const byKey = approvedShiftOutcomes(change);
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
    const draft = diffSides(sideItems(input.published, input.resolvers), pills, "draft", args);
    draft.after.forEach((entry, index) => {
      if (entry) result.pills[index] = entry;
    });
    const draftRemoved = new Set(draft.removed.map((ghost) => ghost.shiftKey).filter(Boolean));
    result.removed = [
      ...result.removed.filter((ghost) => !ghost.shiftKey || !draftRemoved.has(ghost.shiftKey)),
      ...draft.removed,
    ];
  }
  return result;
}

function applyPublish(
  result: ShiftChangeTags,
  change: PublishChange,
  pills: SideItem[],
  input: ResolveShiftChangeTagsInput,
  args: Pick<ResolveShiftChangeTagsInput, "date" | "timeZone">,
): void {
  const past = input.isPastDay ?? false;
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
  result.removed = diff.removed.flatMap((ghost, index) => {
    const shown = { ...ghost, tag: requests.ghost.get(index) ?? ghost.tag };
    return keep(shown.tag) ? [shown] : [];
  });
}
