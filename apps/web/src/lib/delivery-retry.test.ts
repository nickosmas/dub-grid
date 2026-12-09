import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, withDeliveryRetries } from "./delivery-retry";

describe("withDeliveryRetries", () => {
  it("tries again while the outcome asks for it, then returns the first good one", async () => {
    const attempt = vi
      .fn<() => Promise<{ ok: boolean }>>()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });

    const result = await withDeliveryRetries(attempt, ({ value }) => !value?.ok, [0, 0]);

    expect(result).toEqual({ ok: true });
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("stops after the last delay and returns the last outcome", async () => {
    const attempt = vi.fn().mockResolvedValue({ ok: false });

    const result = await withDeliveryRetries(attempt, () => true, [0, 0]);

    expect(result).toEqual({ ok: false });
    expect(attempt).toHaveBeenCalledTimes(3);
  });

  it("retries a thrown error it accepts and rethrows the last one", async () => {
    const attempt = vi.fn().mockRejectedValue(new Error("fetch failed"));

    await expect(withDeliveryRetries(attempt, ({ error }) => !!error, [0])).rejects.toThrow(
      "fetch failed",
    );
    expect(attempt).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry an outcome it refuses", async () => {
    const attempt = vi.fn().mockRejectedValue(new Error("bad request"));

    await expect(withDeliveryRetries(attempt, () => false, [0, 0])).rejects.toThrow("bad request");
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});

describe("isTransientDbError", () => {
  it("retries a lost connection, an overloaded server and a lost race", () => {
    expect(isTransientDbError({ code: "" })).toBe(true);
    expect(isTransientDbError({ code: "08006" })).toBe(true);
    expect(isTransientDbError({ code: "53300" })).toBe(true);
    expect(isTransientDbError({ code: "40001" })).toBe(true);
    expect(isTransientDbError({ code: "PGRST003" })).toBe(true);
  });

  it("doesn't retry a refused row or no error", () => {
    expect(isTransientDbError({ code: "23505" })).toBe(false);
    expect(isTransientDbError({ code: "42501" })).toBe(false);
    expect(isTransientDbError(null)).toBe(false);
  });
});
