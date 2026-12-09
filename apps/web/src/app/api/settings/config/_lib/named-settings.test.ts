import { describe, expect, it, vi } from "vitest";
import { planNamedSettingsSave, saveNamedSettings } from "./named-settings";

type Item = { id: number; name: string };
const toRow = (item: Item, sortOrder: number) => ({ name: item.name, sort_order: sortOrder });

describe("planNamedSettingsSave", () => {
  it("updates existing items, inserts new ones, and keeps the saved order", () => {
    const plan = planNamedSettingsSave<Item>({
      items: [
        { id: 2, name: "LPN" },
        { id: 0, name: "CNA" },
        { id: 1, name: "RN" },
      ],
      existingItems: [
        { id: 1, name: "RN" },
        { id: 2, name: "LPN" },
      ],
      toRow,
    });

    expect(plan.updates).toEqual([
      { id: 2, row: { name: "LPN", sort_order: 0 } },
      { id: 1, row: { name: "RN", sort_order: 2 } },
    ]);
    expect(plan.inserts).toEqual([{ name: "CNA", sort_order: 1 }]);
  });

  it("skips an unchanged item and inserts one whose id no longer exists", () => {
    const plan = planNamedSettingsSave<Item>({
      items: [
        { id: 1, name: "RN" },
        { id: 9, name: "MA" },
      ],
      existingItems: [{ id: 1, name: "RN" }],
      toRow,
      shouldUpdate: (existing, next, sortOrder) => existing.name !== next.name || sortOrder !== 0,
    });

    expect(plan.updates).toEqual([]);
    expect(plan.inserts).toEqual([{ name: "MA", sort_order: 1 }]);
  });
});

describe("saveNamedSettings", () => {
  it("sends the whole save as one call and returns its counts", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { created: 1, updated: 2 }, error: null });

    const result = await saveNamedSettings({ rpc } as never, {
      table: "departments",
      orgId: "org-1",
      deleteIds: [4],
      archiveIds: [5],
      plan: { updates: [], inserts: [] },
      deleteFocusAreaIds: [7],
    });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("save_named_settings", {
      p_table: "departments",
      p_org_id: "org-1",
      p_delete_ids: [4],
      p_archive_ids: [5],
      p_updates: [],
      p_inserts: [],
      p_delete_focus_area_ids: [7],
    });
    expect(result).toEqual({ created: 1, updated: 2 });
  });

  it("throws the database's error rather than reporting a partial save", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: "duplicate key" } });

    await expect(
      saveNamedSettings({ rpc } as never, {
        table: "certifications",
        orgId: "org-1",
        deleteIds: [],
        archiveIds: [],
        plan: { updates: [], inserts: [] },
      }),
    ).rejects.toEqual({ message: "duplicate key" });
  });
});
