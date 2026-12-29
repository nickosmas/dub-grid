import { describe, expect, it } from "vitest";
import type { ScheduleChangeRow } from "@/lib/db/publish-history";
import { withEveryPublishChange } from "./embedded-publish-changes";

const days = (count: number) =>
  Array.from({ length: count }, (_, id) => ({ emp_id: `e-${id}` })) as ScheduleChangeRow[];

describe("withEveryPublishChange (F-328)", () => {
  it("reads all of a publish cut at 1,000 days, and leaves a short one alone", async () => {
    const all = days(1523);
    const read: string[] = [];
    const query = {
      select: () => query,
      eq: (column: string, value: string) => {
        if (column === "publish_history_id") read.push(value);
        return query;
      },
      order: () => query,
      range: async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null }),
    };

    const [long, short] = await withEveryPublishChange(
      { from: () => query } as never,
      "org-1",
      [
        { id: "long", schedule_publish_changes: all.slice(0, 1000) },
        { id: "short", schedule_publish_changes: days(3) },
      ],
      "emp_id",
    );

    expect(long?.schedule_publish_changes).toHaveLength(1523);
    expect(short?.schedule_publish_changes).toHaveLength(3);
    expect(new Set(read)).toEqual(new Set(["long"]));
  });
});
