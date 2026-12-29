import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchWithTimeout,
  RequestTimeoutError,
  settleWithRequestTimeout,
} from "./fetch-with-timeout";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchWithTimeout", () => {
  it("rejects a stalled request with a typed timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              "abort",
              () => reject(new DOMException("timed out", "TimeoutError")),
              { once: true },
            );
          }),
      ),
    );

    await expect(fetchWithTimeout("/bootstrap", {}, 20)).rejects.toBeInstanceOf(
      RequestTimeoutError,
    );
  });

  it("preserves caller cancellation instead of recasting it as a timeout", async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              "abort",
              () => reject(new DOMException("cancelled", "AbortError")),
              { once: true },
            );
          }),
      ),
    );

    const request = fetchWithTimeout("/bootstrap", { signal: controller.signal }, 1_000);
    controller.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("fetchWithTimeout without AbortSignal.any (F-307)", () => {
  const stalled = () =>
    vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const fail = () => reject(new DOMException("stopped", "AbortError"));
          if (init?.signal?.aborted) fail();
          init?.signal?.addEventListener("abort", fail, { once: true });
        }),
    );
  const original = AbortSignal.any;

  beforeEach(() => {
    Reflect.set(AbortSignal, "any", undefined);
  });
  afterEach(() => {
    Reflect.set(AbortSignal, "any", original);
  });

  it("still sends the request and still times out", async () => {
    const fetchMock = stalled();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchWithTimeout("/bootstrap", { signal: new AbortController().signal }, 20),
    ).rejects.toBeInstanceOf(RequestTimeoutError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("still lets the caller cancel, before or during the request", async () => {
    vi.stubGlobal("fetch", stalled());
    const during = new AbortController();
    const request = fetchWithTimeout("/bootstrap", { signal: during.signal }, 1_000);
    during.abort();

    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    await expect(
      fetchWithTimeout("/bootstrap", { signal: AbortSignal.abort() }, 1_000),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("settleWithRequestTimeout", () => {
  it("returns a provider result that settles before its deadline", async () => {
    await expect(settleWithRequestTimeout(Promise.resolve("ready"), 20)).resolves.toBe("ready");
  });

  it("rejects stalled provider work at its owned deadline", async () => {
    vi.useFakeTimers();
    const request = settleWithRequestTimeout(new Promise(() => {}), 20);
    const assertion = expect(request).rejects.toBeInstanceOf(RequestTimeoutError);

    await vi.advanceTimersByTimeAsync(20);
    await assertion;
  });
});
