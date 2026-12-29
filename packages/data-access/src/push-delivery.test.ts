import { describe, expect, it, vi } from "vitest";
import { deleteMobilePushTickets, disableMobilePushTokens } from "./push-delivery";

function fakeDb() {
  const lists: string[][] = [];
  const query = {
    delete: () => query,
    update: () => query,
    is: () => query,
    in: (_column: string, ids: string[]) => {
      lists.push(ids);
      return query;
    },
    error: null,
  };
  return { db: { from: vi.fn(() => query) } as never, lists };
}

describe("push delivery with a long list (F-329)", () => {
  const ids = Array.from({ length: 320 }, (_, index) => `id-${index}`);

  it.each([
    ["tickets", deleteMobilePushTickets],
    ["tokens", disableMobilePushTokens],
  ])("splits the %s so no request's URL is refused", async (_kind, run) => {
    const { db, lists } = fakeDb();
    await run(db, ids);
    expect(lists.map((list) => list.length)).toEqual([150, 150, 20]);
    expect(lists.flat()).toEqual(ids);
  });
});
