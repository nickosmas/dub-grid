import { describe, expect, it } from "vitest";
import { canUseNotes, noteRights } from "./notes";

describe("who can use private notes", () => {
  it("follows the page each role can open", () => {
    const reach = (role: Parameters<typeof canUseNotes>[0][number]) => [
      canUseNotes([role], "organization"),
      canUseNotes([role], "person"),
    ];
    expect(reach("owner")).toEqual([true, true]);
    expect(reach("administrator")).toEqual([true, true]);
    expect(reach("support")).toEqual([true, true]);
    expect(reach("operations")).toEqual([true, false]);
    expect(reach("billing")).toEqual([true, false]);
    expect(reach("security")).toEqual([false, true]);
    expect(reach("engineering")).toEqual([false, false]);
  });

  it("lets the writer, a lead and whoever has it change it, and only the first two delete it", () => {
    const note = { createdBy: "writer", assignedTo: "holder" };
    const rights = (id: string, role: "support" | "administrator" = "support") =>
      noteRights({ id, access: [role] }, note);
    expect(rights("writer")).toEqual({ canChange: true, canDelete: true });
    expect(rights("someone", "administrator")).toEqual({ canChange: true, canDelete: true });
    expect(rights("holder")).toEqual({ canChange: true, canDelete: false });
    expect(rights("someone")).toEqual({ canChange: false, canDelete: false });
  });
});
