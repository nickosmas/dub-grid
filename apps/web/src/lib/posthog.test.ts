import { beforeEach, describe, expect, it, vi } from "vitest";

const posthog = {
  init: vi.fn(),
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  reset: vi.fn(),
};
vi.mock("posthog-js", () => ({ default: posthog }));
vi.mock("@/lib/env", () => ({
  clientEnv: {
    NEXT_PUBLIC_POSTHOG_KEY: "phc_test",
    NEXT_PUBLIC_POSTHOG_HOST: "https://analytics.test",
  },
}));

describe("analytics consent", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("starts capturing once consent is given", async () => {
    const { enablePostHog } = await import("./posthog");
    await enablePostHog();
    expect(posthog.opt_in_capturing).toHaveBeenCalledTimes(1);
  });

  it("captures nothing when consent is withdrawn while the SDK loads", async () => {
    const { enablePostHog, disablePostHog } = await import("./posthog");
    const enabling = enablePostHog();
    disablePostHog();
    await enabling;
    expect(posthog.opt_in_capturing).not.toHaveBeenCalled();
    expect(posthog.opt_out_capturing).toHaveBeenCalled();
  });
});
