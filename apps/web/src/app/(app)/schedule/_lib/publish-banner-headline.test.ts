import { describe, expect, it } from "vitest";
import { publishBannerHeadline } from "./publish-banner-headline";

const names: Record<string, string> = { "user-1": "you", "user-2": "Maria Lopez" };
const base = {
  formatStamp: () => "Dec 13, 3:40 PM",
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
    ).toBe("Published Dec 13, 3:40 PM by Maria Lopez");
  });

  it("reads 'by you' for the viewer's own publish", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-1" },
        countsEveryPublish: true,
        publishCount: 1,
      }),
    ).toBe("Published Dec 13, 3:40 PM by you");
  });

  it("dates the latest of several publishes and names nobody", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-2" },
        countsEveryPublish: true,
        publishCount: 3,
      }),
    ).toBe("Last published Dec 13, 3:40 PM");
  });

  it("names the publisher of staff's own shifts however many publishes there were", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-2" },
        countsEveryPublish: false,
        publishCount: 3,
      }),
    ).toBe("Published Dec 13, 3:40 PM by Maria Lopez");
  });

  it("names nobody when the organization hides the publisher", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: null },
        countsEveryPublish: false,
        publishCount: 1,
      }),
    ).toBe("Published Dec 13, 3:40 PM");
  });

  it("names nobody until the name has loaded", () => {
    expect(
      publishBannerHeadline({
        ...base,
        latest: { publishedAt: "2026-12-14T10:00:00Z", publishedBy: "user-9" },
        countsEveryPublish: true,
        publishCount: 1,
      }),
    ).toBe("Published Dec 13, 3:40 PM");
  });
});
