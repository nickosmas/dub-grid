import { describe, expect, it } from "vitest";
import { alignSegmentsToBefore, unclaimedBeforeIndices } from "./segment-alignment";

const id = (value: string | null) => value;

describe("alignSegmentsToBefore", () => {
  it("pairs an unchanged cell positionally", () => {
    expect(alignSegmentsToBefore(["A", "B"], ["A", "B"], id)).toEqual([0, 1]);
  });

  it("prefers the same position over an equal key elsewhere", () => {
    expect(alignSegmentsToBefore(["A", "A"], ["A", "A"], id)).toEqual([0, 1]);
  });

  it("follows a reordered pair by key", () => {
    expect(alignSegmentsToBefore(["A", "B"], ["B", "A"], id)).toEqual([1, 0]);
  });

  it("reads a straight replacement as one edit", () => {
    expect(alignSegmentsToBefore(["A"], ["B"], id)).toEqual([0]);
  });

  it("marks a second shift added beside a kept one as new", () => {
    expect(alignSegmentsToBefore(["A"], ["A", "B"], id)).toEqual([0, null]);
  });

  it("marks a new shift inserted ahead of a kept one as new", () => {
    expect(alignSegmentsToBefore(["A"], ["B", "A"], id)).toEqual([null, 0]);
  });

  it("keeps the survivor paired when its sibling is removed", () => {
    const alignment = alignSegmentsToBefore(["A", "B"], ["B"], id);
    expect(alignment).toEqual([1]);
    expect(unclaimedBeforeIndices(alignment, 2)).toEqual([0]);
  });

  it("claims a duplicated key once", () => {
    expect(alignSegmentsToBefore(["A", "A"], ["A"], id)).toEqual([0]);
    expect(alignSegmentsToBefore(["A"], ["A", "A"], id)).toEqual([0, null]);
  });

  it("pairs null keys positionally only", () => {
    expect(alignSegmentsToBefore([null], ["A"], id)).toEqual([0]);
    expect(alignSegmentsToBefore(["A", null], [null, "B"], id)).toEqual([0, 1]);
    expect(alignSegmentsToBefore([null, "A"], ["A", "B"], id)).toEqual([1, 0]);
  });

  it("reports every before-segment as removed when nothing survives", () => {
    const alignment = alignSegmentsToBefore(["A", "B"], [], id);
    expect(alignment).toEqual([]);
    expect(unclaimedBeforeIndices(alignment, 2)).toEqual([0, 1]);
  });

  describe("with lasting shift keys", () => {
    interface Shift {
      pair: string;
      key: string | null;
    }
    const pair = (shift: Shift) => shift.pair;
    const key = (shift: Shift) => shift.key;
    const day = { pair: "day:sup", key: "k-day" };
    const evening = { pair: "eve:cn", key: "k-eve" };

    it("pairs the same shift by its key wherever it sits", () => {
      expect(alignSegmentsToBefore([evening], [day, evening], pair, key)).toEqual([null, 0]);
    });

    it("follows an edited shift by key even when its shift and job changed", () => {
      const before = [day, evening];
      const after = [day, { pair: "eve:sup", key: "k-eve" }];
      expect(alignSegmentsToBefore(before, after, pair, key)).toEqual([0, 1]);
    });

    it("tells two shifts with the same shift and job apart", () => {
      const first = { pair: "day:sup", key: "k-1" };
      const second = { pair: "day:sup", key: "k-2" };
      const alignment = alignSegmentsToBefore([first, second], [second], pair, key);
      expect(alignment).toEqual([1]);
      expect(unclaimedBeforeIndices(alignment, 2)).toEqual([0]);
    });

    it("never reads a removed shift and an added one as one edit", () => {
      const alignment = alignSegmentsToBefore(
        [day],
        [{ pair: "day:sup", key: "k-new" }],
        pair,
        key,
      );
      expect(alignment).toEqual([null]);
      expect(unclaimedBeforeIndices(alignment, 1)).toEqual([0]);
    });

    it("falls back to shift and job for a side stored before keys", () => {
      const legacy = { pair: "day:sup", key: null };
      expect(alignSegmentsToBefore([legacy], [day], pair, key)).toEqual([0]);
    });
  });
});
