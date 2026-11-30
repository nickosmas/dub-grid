import { describe, expect, it } from "vitest";
import { isDroppedConnection, saveCellsInTurn } from "./batch-cells";

const dropped = { message: "TypeError: fetch failed", details: "other side closed", code: "" };

describe("isDroppedConnection", () => {
  it("knows a dropped connection from a refusal", () => {
    expect(isDroppedConnection(dropped)).toBe(true);
    expect(isDroppedConnection(new TypeError("fetch failed"))).toBe(true);
    expect(isDroppedConnection({ message: "Optimistic lock failed" })).toBe(false);
    expect(isDroppedConnection({ message: "Past days are corrected, not drafted" })).toBe(false);
    expect(isDroppedConnection(null)).toBe(false);
  });
});

describe("saveCellsInTurn", () => {
  const fail = (error: unknown): unknown => ({ failed: error });

  it("keeps at most the limit in flight and reports outcomes in order", async () => {
    let running = 0;
    let most = 0;
    const outcomes = await saveCellsInTurn(
      Array.from({ length: 20 }, (_cell, index) => index),
      async (cell): Promise<unknown> => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, cell % 3));
        running -= 1;
        return cell * 2;
      },
      fail,
      { limit: 4 },
    );
    expect(most).toBe(4);
    expect(outcomes).toEqual(Array.from({ length: 20 }, (_cell, index) => index * 2));
  });

  it("retries a dropped connection until it saves", async () => {
    let tries = 0;
    const [outcome] = await saveCellsInTurn(
      ["a"],
      async (): Promise<unknown> => {
        tries += 1;
        if (tries < 3) throw dropped;
        return "saved";
      },
      fail,
      { delayMs: 0 },
    );
    expect(outcome).toBe("saved");
    expect(tries).toBe(3);
  });

  it("gives up after the retries, and never retries a refusal", async () => {
    let tries = 0;
    const refusal = { message: "Optimistic lock failed" };
    const outcomes = await saveCellsInTurn(
      ["dropped", "refused"],
      async (cell): Promise<unknown> => {
        tries += 1;
        throw cell === "dropped" ? dropped : refusal;
      },
      fail,
      { delayMs: 0, retries: 2 },
    );
    expect(outcomes).toEqual([{ failed: dropped }, { failed: refusal }]);
    expect(tries).toBe(4);
  });
});
