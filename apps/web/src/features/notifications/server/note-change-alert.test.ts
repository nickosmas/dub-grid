import { describe, expect, it } from "vitest";
import type { ScheduleCellState } from "@dubgrid/contracts";
import { buildNoteChangeAlert, noteChangesToTell, type ChangedNote } from "./note-change-alert";

function note(
  kind: ChangedNote["kind"],
  indicatorName: string,
  date = "2026-10-22",
  shiftId = 1,
): ChangedNote {
  return {
    date,
    kind,
    state: { indicatorTypeId: indicatorName.length, indicatorName, shiftId, jobId: 7 },
  };
}

const cell = (shiftId: number): ScheduleCellState => ({
  kind: "worked",
  segments: [{ shiftId, jobId: 7, position: 0 }],
  absenceTypeId: null,
  customStartTime: null,
  customEndTime: null,
  seriesId: null,
  fromRecurring: false,
});

const build = (notes: ChangedNote[], showDetails = true) =>
  buildNoteChangeAlert({ empId: "emp-1", notes, showDetails, publishHistoryId: "h-1" });

describe("buildNoteChangeAlert", () => {
  it("names the note, and its day once", () => {
    const alert = build([note("new", "Float")]);
    expect(alert?.title).toBe("Schedule note added for Thu, Oct 22");
    expect(alert?.message).toBe("Float added.");
    expect(alert?.metadata).toEqual({
      empId: "emp-1",
      date: "2026-10-22",
      dates: ["2026-10-22"],
      publishHistoryId: "h-1",
    });
    expect(alert?.email.days).toEqual([
      {
        date: "2026-10-22",
        rows: [
          {
            label: "Note",
            tone: "muted",
            total: null,
            items: [{ kicker: null, lines: [[{ text: "Float added" }]] }],
          },
        ],
      },
    ]);
    expect(alert?.email.action?.href).toContain("2026-10-22");
  });

  it("says which day each note is on when there are several", () => {
    const alert = build([note("deleted", "Reading", "2026-10-23"), note("new", "Float")]);
    expect(alert?.title).toBe("Schedule notes changed on 2 days");
    expect(alert?.message).toBe("Float added on Thu, Oct 22; Reading removed on Fri, Oct 23.");
  });

  it("lists three changes and how many more, with every one in the email", () => {
    const alert = build(["A", "BB", "CCC", "DDDD", "EEEEE"].map((name) => note("new", name)));
    expect(alert?.message).toBe("A added; BB added; CCC added; and 2 more.");
    expect(alert?.email.days[0]?.rows[0]?.items).toHaveLength(5);
  });

  it("doesn't name a removed note where staff don't see what a shift was", () => {
    const alert = build([note("deleted", "Reading"), note("new", "Float")], false);
    expect(alert?.message).toBe("Float added; A note removed.");
    expect(JSON.stringify(alert)).not.toContain("Reading");
  });

  it("is nothing when no note changed", () => {
    expect(build([])).toBeNull();
  });
});

describe("noteChangesToTell", () => {
  it("leaves out a note that went with its shift", () => {
    const removed = note("deleted", "Float");
    expect(noteChangesToTell([removed], new Map([[removed.date, null]]))).toEqual([]);
    expect(noteChangesToTell([removed], new Map([[removed.date, cell(2)]]))).toEqual([]);
  });

  it("keeps a note taken off a shift that stayed", () => {
    const removed = note("deleted", "Float");
    expect(noteChangesToTell([removed], new Map([[removed.date, cell(1)]]))).toEqual([removed]);
    expect(noteChangesToTell([removed], new Map())).toEqual([removed]);
  });

  it("leaves out a note that followed its shift to a new one", () => {
    const moved = [note("deleted", "Float"), note("new", "Float", "2026-10-22", 2)];
    expect(noteChangesToTell(moved, new Map([["2026-10-22", cell(2)]]))).toEqual([]);
  });

  it("leaves out a note taken off and put back, but not one moved between two shifts", () => {
    expect(noteChangesToTell([note("deleted", "Float"), note("new", "Float")], new Map())).toEqual(
      [],
    );
    const moved = [note("deleted", "Float"), note("new", "Float", "2026-10-22", 2)];
    expect(noteChangesToTell(moved, new Map())).toEqual(moved);
  });
});
