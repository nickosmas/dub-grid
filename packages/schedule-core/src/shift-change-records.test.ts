import { describe, expect, it } from "vitest";
import {
  foldShiftChangeRecords,
  shiftChangeRecordFromRow,
  type ShiftChangeRecord,
} from "./shift-change-records";

const day = { shiftId: 1, jobId: 10, isMentored: false, start: null, end: null };
const evening = { shiftId: 2, jobId: 10, isMentored: false, start: null, end: null };

describe("shiftChangeRecordFromRow", () => {
  it("reads a row and keeps only known request roles", () => {
    expect(
      shiftChangeRecordFromRow({
        item: "shift",
        shift_key: "k1",
        kind: "added",
        from_item: null,
        to_item: day,
        request_role: "taken",
      }),
    ).toEqual({
      item: "shift",
      shiftKey: "k1",
      kind: "added",
      from: null,
      to: day,
      requestRole: "taken",
    });
    expect(
      shiftChangeRecordFromRow({
        item: "shift",
        shift_key: "k1",
        kind: "changed",
        from_item: day,
        to_item: evening,
        request_role: "other",
      }).requestRole,
    ).toBeNull();
  });
});

describe("foldShiftChangeRecords", () => {
  it("keeps each shift's earliest before and latest after", () => {
    const later = { ...day, start: "08:00", end: "16:00" };
    const folded = foldShiftChangeRecords([
      [{ item: "shift", shiftKey: "k1", kind: "changed", from: day, to: { ...day, jobId: 11 } }],
      [{ item: "shift", shiftKey: "k1", kind: "changed", from: { ...day, jobId: 11 }, to: later }],
    ]);
    expect(folded).toEqual([
      expect.objectContaining({ shiftKey: "k1", kind: "changed", from: day, to: later }),
    ]);
  });

  it("drops a shift that ends where it started and one added then removed", () => {
    const folded = foldShiftChangeRecords([
      [
        { item: "shift", shiftKey: "k1", kind: "changed", from: day, to: evening },
        { item: "shift", shiftKey: "k2", kind: "added", from: null, to: evening },
      ],
      [
        { item: "shift", shiftKey: "k1", kind: "changed", from: evening, to: day },
        { item: "shift", shiftKey: "k2", kind: "removed", from: evening, to: null },
      ],
    ]);
    expect(folded).toEqual([]);
  });

  it("keeps a picked-up shift's part through a later publish, and leaves the other shift out", () => {
    const records: ShiftChangeRecord[][] = [
      [
        {
          item: "shift",
          shiftKey: "picked",
          kind: "added",
          from: null,
          to: day,
          requestRole: "taken",
        },
      ],
      [
        {
          item: "shift",
          shiftKey: "picked",
          kind: "changed",
          from: day,
          to: { ...day, start: "08:00", end: "16:00" },
        },
      ],
    ];
    expect(foldShiftChangeRecords(records)).toEqual([
      expect.objectContaining({ shiftKey: "picked", kind: "added", requestRole: "taken" }),
    ]);
  });
});
