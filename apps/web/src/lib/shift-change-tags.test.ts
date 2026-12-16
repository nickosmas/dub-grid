import { describe, expect, it } from "vitest";
import type { ShiftChangeResolvers } from "@dubgrid/schedule-core";
import type { PublishChange, ScheduleCellState } from "@/types";
import {
  cellMarksPublishChange,
  resolveShiftChangeTags,
  type ShiftChangeTags,
} from "./shift-change-tags";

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

  it("tags a draft on a day that had nothing New for the grid", () => {
    const draft = worked([{ shift: 1, key: "a" }]);
    expect(resolve(draft, { published: null }).pills[0]!.tag).toMatchObject({
      word: "New",
      source: "draft",
    });
  });

  it("leaves a draft on a day that had nothing untagged for the shift panel", () => {
    const draft = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const panel = { published: null, draftNewOnEmptyDay: false };
    expect(words(resolve(draft, panel))).toEqual([null, null]);
    expect(words(resolve(absent(4), panel))).toEqual([null]);
  });

  it("tags a draft shift New when it joins one already there, in the panel too", () => {
    const live = worked([{ shift: 1, key: "a" }]);
    const draft = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    expect(
      resolve(draft, { published: live, draftNewOnEmptyDay: false }).pills[1]!.tag,
    ).toMatchObject({
      word: "New",
      source: "draft",
    });
  });

  it("tags a draft absence New beside a published shift", () => {
    const live = worked([{ shift: 1, key: "a" }]);
    const draft = worked([{ shift: 1, key: "a" }], { absenceTypeId: 5 });
    expect(words(resolve(draft, { published: live }))).toEqual([null, "New"]);
  });

  it("keeps a published New under a draft on a day that had nothing", () => {
    const after = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(after, {
      published: null,
      draftNewOnEmptyDay: false,
      publishChange: published(null, after),
    });
    expect(tags.pills[0]!.tag).toMatchObject({ word: "New", source: "publish" });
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

describe("resolveShiftChangeTags, pairing edge cases", () => {
  it("never pairs two lasting keys, even for the same shift and job", () => {
    const before = worked([{ shift: 1, key: "a" }]);
    const after = worked([{ shift: 1, key: "b" }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["New"]);
    expect(ghosts(tags)).toHaveLength(1);
  });

  it("reads two shifts that only swapped places as no change", () => {
    const before = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const after = worked([
      { shift: 2, key: "b" },
      { shift: 1, key: "a" },
    ]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual([null, null]);
    expect(tags.removed).toEqual([]);
  });

  it("pairs shifts stored before keys by what they are, wherever they sit", () => {
    const before = worked([{ shift: 1 }, { shift: 2 }]);
    const after = worked([{ shift: 2 }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual([null]);
    expect(ghosts(tags)).toEqual([expect.stringMatching(/^Removed: Day Shift/)]);
  });

  it("still draws one of two alike keyless shifts as removed", () => {
    const before = worked([{ shift: 1 }, { shift: 1 }]);
    const after = worked([{ shift: 1 }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual([null]);
    expect(tags.removed).toHaveLength(1);
  });

  it("reads one keyless shift replaced by another as Changed", () => {
    const before = worked([{ shift: 1 }]);
    const after = worked([{ shift: 2 }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom?.item?.plain).toContain("Day Shift");
  });

  it("tags a new job on the same shift Changed, naming the old job", () => {
    const before = worked([{ shift: 1, job: 10, key: "a" }]);
    const after = worked([{ shift: 1, job: 11, key: "a" }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom?.item?.plain).toContain("Registered Nurse");
  });

  it("tags mentoring alone Changed, with no item and the old state as a note", () => {
    const before = worked([{ shift: 1, key: "a", mentored: true }]);
    const after = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.pills[0]!.changedFrom).toEqual({ item: null, notes: ["Mentored"] });
  });

  it("leaves an unchanged day untagged", () => {
    const day = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(day, { publishChange: published(day, day) });
    expect(words(tags)).toEqual([null]);
    expect(tags.removed).toEqual([]);
  });
});

describe("resolveShiftChangeTags, absences beside shifts", () => {
  const withSick = (times?: { start: string; end: string }) =>
    worked([{ shift: 1, key: "a" }], {
      absenceTypeId: 5,
      ...(times ? { absenceStartTime: times.start, absenceEndTime: times.end } : {}),
    });

  it("tags a moved absence beside a shift Changed, and not the shift", () => {
    const before = withSick({ start: "11:00", end: "15:00" });
    const after = withSick({ start: "13:00", end: "15:00" });
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual([null, "Changed"]);
  });

  it("reads an absence beside a shift that became a whole-day absence as Removed plus New", () => {
    const before = withSick();
    const after = absent(4);
    const tags = resolve(after, { publishChange: published(before, after) });
    expect(words(tags)).toEqual(["New"]);
    expect(tags.removed.map((ghost) => ghost.tag.word)).toEqual(["Removed", "Removed"]);
  });

  it("never puts a whole-day absence's tag on an absence beside a shift", () => {
    const live = absent(4);
    const draft = withSick();
    const tags = resolve(draft, {
      published: live,
      publishChange: published(null, live),
    });
    // The draft says both pills are new; the publish's Vacation is the draft's ghost.
    expect(tags.pills.map((pill) => pill.tag?.source)).toEqual(["draft", "draft"]);
    expect(ghosts(tags)).toEqual([expect.stringMatching(/^Removed: Vacation/)]);
  });
});

describe("resolveShiftChangeTags, a publish under a draft", () => {
  it("keeps a published New on its shift after the draft removes the shift before it", () => {
    const live = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const draft = worked([{ shift: 2, key: "b" }]);
    const tags = resolve(draft, {
      published: live,
      publishChange: published(worked([{ shift: 1, key: "a" }]), live),
    });
    expect(tags.pills[0]!.tag).toMatchObject({ word: "New", source: "publish" });
    expect(tags.removed.map((ghost) => [ghost.tag.word, ghost.tag.source])).toEqual([
      ["Removed", "draft"],
    ]);
  });

  it("finds a keyless published New by what it is when the draft shifts places", () => {
    const live = worked([{ shift: 1 }, { shift: 2 }]);
    const draft = worked([{ shift: 2 }]);
    const tags = resolve(draft, {
      published: live,
      publishChange: published(worked([{ shift: 1 }]), live),
    });
    expect(tags.pills[0]!.tag).toMatchObject({ word: "New", source: "publish" });
  });

  it("never moves a published tag onto a shift with another lasting key", () => {
    const live = worked([{ shift: 1, key: "a" }]);
    const draft = worked([{ shift: 1, key: "z" }]);
    const tags = resolve(draft, {
      published: live,
      publishChange: published(null, live),
    });
    expect(tags.pills[0]!.tag).toMatchObject({ word: "New", source: "draft" });
  });

  it("does not draw a published removal the draft put back", () => {
    const before = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const live = worked([{ shift: 1, key: "a" }]);
    const draft = before;
    const tags = resolve(draft, { published: live, publishChange: published(before, live) });
    expect(tags.removed).toEqual([]);
    expect(tags.pills[1]!.tag).toMatchObject({ word: "New", source: "draft" });
  });
});

describe("resolveShiftChangeTags, requests by shift", () => {
  const swap = {
    id: "r-2",
    type: "swap",
    requesterEmpId: "emp-1",
    targetEmpId: "emp-2",
    fromCallOff: false,
  } as unknown as PublishChange["approvedRequest"];
  const record = (shiftKey: string, kind: string, requestRole: string) =>
    ({ item: "shift", shiftKey, kind, requestRole }) as unknown as NonNullable<
      PublishChange["shiftChanges"]
    >[number];

  it("tags the shift received in a swap and the one given, and nothing else", () => {
    const before = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "kept" },
    ]);
    const after = worked([
      { shift: 1, key: "theirs" },
      { shift: 2, key: "kept" },
    ]);
    const tags = resolve(after, {
      publishChange: published(before, after, {
        approvedRequest: swap,
        shiftChanges: [record("theirs", "added", "swapped"), record("a", "removed", "swapped")],
      }),
    });
    expect(words(tags)).toEqual(["Swapped", null]);
    expect(tags.removed.map((ghost) => ghost.tag.word)).toEqual(["Swapped"]);
  });

  it("tags a called-off shift's ghost Called off in red", () => {
    const callOff = { ...swap, type: "calloff" } as PublishChange["approvedRequest"];
    const before = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(null, {
      publishChange: published(before, null, {
        approvedRequest: callOff,
        shiftChanges: [record("a", "removed", "called_off")],
      }),
    });
    expect(tags.removed.map((ghost) => [ghost.tag.word, ghost.tag.tone])).toEqual([
      ["Called off", "deleted"],
    ]);
  });

  it("falls back to the day's word when an approval has no per-shift records", () => {
    const pickup = {
      ...swap,
      type: "pickup",
      targetEmpId: null,
    } as PublishChange["approvedRequest"];
    const after = worked([{ shift: 2, key: "b" }]);
    const tags = resolve(after, {
      publishChange: published(null, after, { approvedRequest: pickup, shiftChanges: [] }),
    });
    expect(tags.pills[0]!.tag).toMatchObject({ fromRequest: true, tone: "new" });
  });
});

describe("resolveShiftChangeTags, past days and hidden details", () => {
  it("keeps Changed and Removed on a day before today", () => {
    const before = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const after = worked([{ shift: 1, key: "a" }], {
      customStartTime: "09:00",
      customEndTime: "17:00",
    });
    const tags = resolve(after, { isPastDay: true, publishChange: published(before, after) });
    expect(words(tags)).toEqual(["Changed"]);
    expect(tags.removed).toHaveLength(1);
  });

  it("says New on every shift of a hidden addition", () => {
    const after = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const tags = resolve(after, {
      publishChange: { ...published(null, after), detailsHidden: true },
    });
    expect(words(tags)).toEqual(["New", "New"]);
    expect(tags.removed).toEqual([]);
  });

  it("marks a hidden removal on the empty cell", () => {
    const tags = resolve(null, {
      publishChange: {
        ...published(worked([{ shift: 1, key: "a" }]), null),
        detailsHidden: true,
      },
    });
    expect(tags.pills).toEqual([]);
    expect(tags.cellRemoved).toMatchObject({ word: "Removed", source: "publish" });
  });
});

describe("resolveShiftChangeTags, the day off", () => {
  const OFF = 4;

  it("draws no ghost for a day off that shifts replaced", () => {
    const before = absent(OFF);
    const after = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const tags = resolve(after, {
      dayOffAbsenceTypeId: OFF,
      publishChange: published(before, after),
    });
    expect(words(tags)).toEqual(["New", "New"]);
    expect(tags.removed).toEqual([]);
  });

  it("keeps New on a day that has passed since its publish", () => {
    const after = worked([
      { shift: 1, key: "a" },
      { shift: 2, key: "b" },
    ]);
    const tags = resolve(after, {
      isPastDay: true,
      timeZone: "America/Los_Angeles",
      dayOffAbsenceTypeId: OFF,
      publishChange: {
        ...published(absent(OFF), after),
        publishedAt: "2026-12-10T01:44:00.000Z",
      } as PublishChange,
    });
    expect(words(tags)).toEqual(["New", "New"]);
  });

  it("drops New on a day that had already passed when it was published", () => {
    const after = worked([{ shift: 1, key: "a" }]);
    const tags = resolve(after, {
      isPastDay: true,
      timeZone: "America/Los_Angeles",
      publishChange: {
        ...published(null, after),
        publishedAt: "2026-12-11T18:00:00.000Z",
      } as PublishChange,
    });
    expect(words(tags)).toEqual([null]);
  });

  it("draws no ghost for a draft that schedules someone on their day off", () => {
    const tags = resolve(worked([{ shift: 1, key: "a" }]), {
      dayOffAbsenceTypeId: OFF,
      published: absent(OFF),
    });
    expect(tags.removed).toEqual([]);
  });

  it("still draws a removed day off when nothing took its place", () => {
    const tags = resolve(null, {
      dayOffAbsenceTypeId: OFF,
      publishChange: published(absent(OFF), null),
    });
    expect(ghosts(tags)).toEqual([expect.stringMatching(/^Removed: Vacation/)]);
  });

  it("still draws another absence that shifts replaced", () => {
    const tags = resolve(worked([{ shift: 1, key: "a" }]), {
      dayOffAbsenceTypeId: OFF,
      publishChange: published(absent(5), worked([{ shift: 1, key: "a" }])),
    });
    expect(ghosts(tags)).toEqual([expect.stringMatching(/^Removed: Sick/)]);
  });
});

describe("cellMarksPublishChange", () => {
  const publishTag = {
    word: "Changed",
    tone: "changed",
    source: "publish",
    fromRequest: false,
  } as const;
  const draftTag = { ...publishTag, source: "draft" } as const;
  const ghost = (tag: typeof publishTag | typeof draftTag) =>
    ({
      item: {},
      tag,
      shiftKey: null,
      pairKey: "absence:1",
    }) as unknown as ShiftChangeTags["removed"][number];

  it("counts a published change on a shift, a removed shift or the whole cell", () => {
    expect(
      cellMarksPublishChange({
        pills: [{ tag: publishTag }],
        removed: [],
        cellRemoved: null,
      } as unknown as ShiftChangeTags),
    ).toBe(true);
    expect(
      cellMarksPublishChange({
        pills: [],
        removed: [ghost(publishTag)],
        cellRemoved: null,
      } as unknown as ShiftChangeTags),
    ).toBe(true);
    expect(
      cellMarksPublishChange({
        pills: [],
        removed: [],
        cellRemoved: publishTag,
      } as unknown as ShiftChangeTags),
    ).toBe(true);
  });

  it("leaves out drafts and cells with nothing tagged", () => {
    expect(cellMarksPublishChange(null)).toBe(false);
    expect(
      cellMarksPublishChange({
        pills: [{ tag: draftTag }, { tag: null }],
        removed: [ghost(draftTag)],
        cellRemoved: draftTag,
      } as unknown as ShiftChangeTags),
    ).toBe(false);
  });
});
