// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { PlatformAccess } from "@dubgrid/authz";
import { summarizeBillingHistory } from "../billing-history";
import { readDeletedBillingHistory, readDeletedOrganization } from "./deleted-organizations";

const ROW = {
  org_id: "org-1",
  name: "Birch House",
  slug: "birch",
  joined_at: "2026-01-05T00:00:00Z",
  archived_at: "2026-06-10T00:00:00Z",
  deleted_at: "2026-09-10T00:00:00Z",
  staff_count: 12,
  super_admins: [],
  billing: { status: "canceled", subscriptions: [] },
  seat_history: [{ seats: 9, source: "sync", recordedAt: "2026-02-01T00:00:00Z" }],
  invoices: [
    {
      stripeInvoiceId: "in_1",
      kind: "paid",
      amountCents: 4200,
      currency: "usd",
      occurredAt: "2026-03-01T00:00:00Z",
    },
  ],
  notes: [{ id: "n1", body: "Called" }],
  visits: [{ kind: "view" }],
};

function db(rows: unknown[]) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq"]) chain[method] = () => chain;
  chain.range = async () => ({ data: rows, error: null });
  chain.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
  return { from: () => chain } as unknown as Pick<SupabaseClient, "from">;
}
const read = (access: PlatformAccess) => readDeletedOrganization(db([ROW]), "org-1", access);

describe("a deleted organization's record", () => {
  it("shows an Owner everything", async () => {
    const record = await read(["owner"]);
    expect(record?.invoices).toHaveLength(1);
    expect(record?.notes).toHaveLength(1);
    expect(record?.visits).toHaveLength(1);
  });

  it("keeps each part to the roles that work on it", async () => {
    const support = await read(["support"]);
    expect(support).toMatchObject({ name: "Birch House", billing: null, invoices: null });
    expect(support?.seatHistory).toBeNull();
    expect(support?.visits).toBeNull();
    expect(support?.notes).toHaveLength(1);

    const billing = await read(["billing"]);
    expect(billing?.invoices).toHaveLength(1);
    expect(billing?.visits).toBeNull();
  });

  it("is null when nothing was kept", async () => {
    expect(await readDeletedOrganization(db([]), "org-1", ["owner"])).toBeNull();
  });
});

describe("billing history of deleted organizations", () => {
  it("still counts what they paid, and their seats only until they left", async () => {
    const { invoices, seats } = await readDeletedBillingHistory(db([ROW]));
    const { months } = summarizeBillingHistory(invoices, seats, {
      now: new Date("2026-07-15T00:00:00Z"),
    });
    const month = (key: string) => months.find((entry) => entry.month === key);
    expect(month("2026-03")?.revenue).toEqual([{ currency: "usd", paidCents: 4200 }]);
    expect(month("2026-05")?.billedSeats).toBe(9);
    expect(month("2026-06")?.billedSeats).toBe(0);
  });
});
