import { describe, expect, it } from "vitest";
import { cellOpenGate } from "./cell-open-gate";

const day = new Date(2026, 11, 7);
const withShift = new Set(["shift-cell"]);
const ownOpenable = new Set(["own-cell"]);
const hasNoteShift = (empId: string) => withShift.has(empId);
const canViewerOpenCell = (empId: string) => ownOpenable.has(empId);

describe("cellOpenGate", () => {
  it("opens every cell for someone who edits shifts", () => {
    expect(
      cellOpenGate({ canEditShifts: true, canEditNotes: false, hasNoteShift, canViewerOpenCell }),
    ).toBeUndefined();
    expect(
      cellOpenGate({ canEditShifts: true, canEditNotes: true, hasNoteShift, canViewerOpenCell }),
    ).toBeUndefined();
  });

  it("opens only cells with a shift, or their own openable cells, for a notes-only editor", () => {
    const gate = cellOpenGate({
      canEditShifts: false,
      canEditNotes: true,
      hasNoteShift,
      canViewerOpenCell,
    });
    expect(gate?.("shift-cell", day)).toBe(true);
    expect(gate?.("own-cell", day)).toBe(true);
    expect(gate?.("empty-cell", day)).toBe(false);
  });

  it("opens only their own openable cells for someone who edits neither", () => {
    const gate = cellOpenGate({
      canEditShifts: false,
      canEditNotes: false,
      hasNoteShift,
      canViewerOpenCell,
    });
    expect(gate?.("own-cell", day)).toBe(true);
    expect(gate?.("shift-cell", day)).toBe(false);
  });
});
