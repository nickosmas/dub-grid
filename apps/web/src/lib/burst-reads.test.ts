import { describe, expect, it, vi } from "vitest";
import { createBurstReads } from "./burst-reads";

function setup() {
  let clock = 1_000;
  const share = createBurstReads<string>(1_000, () => clock);
  return { share, advance: (ms: number) => (clock += ms) };
}

describe("createBurstReads", () => {
  it("reads once for requests that land together", async () => {
    const { share } = setup();
    const read = vi.fn(async () => "Ada");
    expect(await Promise.all([share("org:1", read), share("org:1", read)])).toEqual(["Ada", "Ada"]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("never answers one key with another's", async () => {
    const { share } = setup();
    expect(await share("org-1:ada", async () => "Ada")).toBe("Ada");
    expect(await share("org-2:ada", async () => "Other")).toBe("Other");
  });

  it("reads again once the window has passed", async () => {
    const { share, advance } = setup();
    await share("k", async () => "old");
    advance(1_000);
    expect(await share("k", async () => "new")).toBe("new");
  });

  it("does not remember a failure", async () => {
    const { share } = setup();
    await expect(share("k", async () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(await share("k", async () => "back")).toBe("back");
  });
});
