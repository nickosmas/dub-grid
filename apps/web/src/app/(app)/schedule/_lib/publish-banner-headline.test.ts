import { describe, expect, it } from "vitest";
import { publishBannerHeadline } from "./publish-banner-headline";

const names: Record<string, string> = { "user-1": "you", "user-2": "Maria Lopez" };
const base = {
  formatRelative: () => "2 hr ago",
  nameOf: (userId: string) => names[userId] ?? null,
};

describe("publishBannerHeadline", () => {
  it("names who published one publish", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-2" },
        countsEveryPublish: true,
        publishCount: 1,
      }),
    ).toBe("Published 2 hr ago by Maria Lopez");
  });

  it("reads 'by you' for the viewer's own publish", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-1" },
        countsEveryPublish: true,
        publishCount: 1,
      }),
    ).toBe("Published 2 hr ago by you");
  });

  it("names nobody when it counts several publishes", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-2" },
        countsEveryPublish: true,
        publishCount: 3,
      }),
    ).toBe("Published 2 hr ago");
  });

  it("names the publisher of staff's own shifts however many publishes there were", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-2" },
        countsEveryPublish: false,
        publishCount: 3,
      }),
    ).toBe("Published 2 hr ago by Maria Lopez");
  });

  it("names nobody when the organization hides the publisher", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: null },
        countsEveryPublish: false,
        publishCount: 1,
      }),
    ).toBe("Published 2 hr ago");
  });

  it("names nobody until the name has loaded", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-9" },
        countsEveryPublish: true,
        publishCount: 1,
      }),
    ).toBe("Published 2 hr ago");
  });
});
