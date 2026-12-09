import { describe, expect, it } from "vitest";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import type { PublishChange, ScheduleCellState } from "@/types";
import { resolveShiftChangeTags, type ShiftChangeTags } from "./shift-change-tags";

const DATE = "2026-12-09";

const SHIFTS: Record<number, { name: string; start: string; end: string }> = {
  1: { name: "Day Shift", start: "07:00", end: "15:00" },
  2: { name: "Evening Shift", start: "15:00", end: "23:00" },
};

const resolvers: ShiftChangeResolvers = {
  segment: (shiftId, jobId) => {
    const shift = shiftId == null ? null : SHIFTS[shiftId];
    return {
      shiftName: shift?.name ?? null,
      jobName: jobId === 10 ? "Registered Nurse" : "CNA",
      focusAreaId: 1,
      defaultStart: shift?.start ?? null,
      defaultEnd: shift?.end ?? null,
    };
  },
  absenceType: (id) => ({ name: id === 4 ? "Vacation" : "Sick" }),
  focusArea: () => "Skilled Nursing",
};

interface Seg {
  shift: number;
  job?: number;
  key?: string;
  mentored?: boolean;
}

function worked(segments: Seg[], extra: Partial<ScheduleCellState> = {}): ScheduleCellState {
  return {
    kind: "worked",
    segments: segments.map((segment, position) => ({
      shiftId: segment.shift,
      jobId: segment.job ?? 10,
      position,
      isMentored: segment.mentored ?? false,
      shiftKey: segment.key ?? null,
    })),
    absenceTypeId: null,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
    ...extra,
  };
}

function absent(absenceTypeId: number): ScheduleCellState {
  return {
    kind: "absence",
    segments: [],
    absenceTypeId,
    customStartTime: null,
    customEndTime: null,
    seriesId: null,
    fromRecurring: false,
  };
}

function published(
  from: ScheduleCellState | null,
  to: ScheduleCellState | null,
  extra: Partial<PublishChange> = {},
): PublishChange {
  return {
    empId: "emp-1",
    date: DATE,
    kind: !from ? "new" : !to ? "deleted" : "modified",
    fromState: from,
    toState: to,
    ...extra,
  };
}

function words(tags: ShiftChangeTags): Array<string | null> {
  return tags.pills.map((pill) => pill.tag?.word ?? null);
}

function ghosts(tags: ShiftChangeTags): string[] {
  return tags.removed.map((ghost) => `${ghost.tag.word}: ${ghost.item.plain}`);
}

const resolve = (
  current: ScheduleCellState | null,
  rest: Partial<Parameters<typeof resolveShiftChangeTags>[0]> = {},
) => resolveShiftChangeTags({ date: DATE, resolvers, current, ...rest });

describe("resolveShiftChangeTags, one shift", () => {
  it("tags a published addition New", () => {
    const day = worked([{ shift: 1, key: "a" }]);
    expect(words(resolve(day, { publishChange: published(null, day) }))).toEqual(["New"]);
  });

  it("tags nothing on a period's first publication", () => {
    const day = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(day, { publishChange: published(null, day, { isNewAddition: false }) });
    expect(words(tags)).toEqual([null]);
  });

  it("tags a time change Changed, with what it was", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([{ shift: 1, key: "a" }], {
      customStartTime: "09:00",
      customEndTime: "17:00",
    });
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom?.item?.plain).toContain("7:00 AM - 3:00 PM");
  });

  it("reads the same key with a new shift as the shift changed", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([{ shift: 2, key: "a" }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom?.item?.plain).toContain("Day Shift");
  });

  it("reads a different key as one shift removed and another new", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([{ shift: 2, key: "b" }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["New"]);
    expect(ghosts(tags)).toEqual([expect.stringContaining("Removed: Day Shift")]);
    expect(tags.pills[0]!.changedFrom).toBeNull();
  });

  it("tags a mentoring change Changed with a note", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([{ shift: 1, key: "a", mentored: true }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom).toEqual({ item: null, notes: ["Not mentored"] });
  });

  it("draws a removed shift as a ghost", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(null, { publishChange: published(before, null) });
    expect(words(tags)).toEqual([]);
    expect(ghosts(tags)).toEqual([expect.stringContaining("Removed: Day Shift")]);
  });
});

describe("resolveShiftChangeTags, absences", () => {
  it("reads a shift replaced by a whole-day absence as Removed plus New", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = absent(4);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["New"]);
    expect(ghosts(tags)).toEqual([expect.stringContaining("Removed: Day Shift")]);
  });

  it("reads an absence replaced by a shift as Removed plus New", () => {
    const after = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(after, { publishChange: published(absent(4), after) });
    expect(words(tags)).toEqual(["New"]);
    expect(ghosts(tags)).toEqual(["Removed: Vacation (all day)"]);
  });

  it("tags an absence that changed type Changed", () => {
    const tags = resolve(absent(5), { publishChange: published(absent(4), absent(5)) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom?.item?.plain).toBe("Vacation (all day)");
  });

  it("tags an absence added beside a shift New, and leaves the shift alone", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([{ shift: 1, key: "a" }], {
      absenceTypeId: 5,
      absenceStartTime: "11:00",
      absenceEndTime: "15:00",
    });
    expect(words(resolve(after, { publishChange: published(before, after) }))).toEqual([
      null,
      "New",
    ]);
  });
});

describe("resolveShiftChangeTags, two shifts", () => {
  it("tags only the added second shift", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    expect(words(resolve(after, { publishChange: published(before, after) }))).toEqual([
      null,
      "New",
    ]);
  });

  it("leaves the survivor untagged when one of two is removed", () => {
    const before = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const after = worked([{ shift: 2, key: "b" }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual([null]);
    expect(ghosts(tags)).toEqual([expect.stringContaining("Removed: Day Shift")]);
  });

  it("tags each changed shift with its own Changed from", () => {
    const before = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const after = worked(
      [
        { shift: 1, key: "a", job: 11 },
        { shift: 2, key: "b" },
      ],
      { customStartTime: "|16:00", customEndTime: "|23:00" },
    );
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed", "Changed"]);
    expect(tags.pills[0]!.changedFrom?.item?.plain).toContain("Registered Nurse");
    expect(tags.pills[1]!.changedFrom?.item?.plain).toContain("3:00 PM");
  });
});

describe("resolveShiftChangeTags, requests", () => {
  const request = {
    id: "r-1",
    type: "pickup",
    requesterEmpId: "emp-1",
    targetEmpId: null,
    fromCallOff: false,
  } as unknown as PublishChange["approvedRequest"];

  it("tags the picked-up shift with the request's word, not the day", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const tags = resolve(after, {
      publishChange: published(before, after, {
        approvedRequest: request,
        shiftChanges: [
          {
            item: "shift",
            shiftKey: "b",
            kind: "added",
            requestRole: "taken",
          } as unknown as NonNullable<PublishChange["shiftChanges"]>[number],
        ],
      }),
    });
    expect(words(tags)).toEqual([null, "Picked up"]);
    expect(tags.pills[1]!.tag).toMatchObject({ tone: "new", fromRequest: true });
  });

  it("drops Picked up and New on a day before today", () => {
    const after = worked([{ shift: 2, key: "b" }]);
    const tags = resolve(after, {
      isPastDay: true,
      publishChange: published(null, after, { approvedRequest: request }),
    });
    expect(words(tags)).toEqual([null]);
  });
});

describe("resolveShiftChangeTags, drafts and hidden details", () => {
  it("lets the draft outrank a published change on the same shift", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const live = worked([{ shift: 1, key: "a" }], {
      customStartTime: "09:00",
      customEndTime: "17:00",
    });
    const draft = worked([{ shift: 2, key: "a" }]);
    const tags = resolve(draft, { published: live, publishChange: published(before, live) });
    expect(tags.pills[0]!.tag).toMatchObject({ word: "Changed", source: "draft" });
    expect(tags.pills[0]!.changedFrom?.item?.plain).toContain("9:00 AM");
  });

  it("tags a draft addition New from the draft", () => {
    const draft = worked([{ shift: 1, key: "a" }]);
    expect(resolve(draft, { published: null }).pills[0]!.tag).toMatchObject({
      word: "New",
      source: "draft",
    });
  });

  it("draws a shift removed in the draft as a draft ghost", () => {
    const live = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const draft = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(draft, { published: live });
    expect(words(tags)).toEqual([null]);
    expect(tags.removed.map((ghost) => ghost.tag.source)).toEqual(["draft"]);
  });

  it("says only Changed when details are hidden", () => {
    const after = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(after, {
      publishChange: { ...published(null, after), kind: "modified", detailsHidden: true },
    });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom).toBeNull();
  });
});
