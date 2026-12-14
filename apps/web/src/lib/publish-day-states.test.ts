import { describe, expect, it } from "vitest";
import {
  buildPublishStateRuns,
  dayPublishStatus,
  formatDayRun,
  publishStateLabel,
  type PublishStateDay,
} from "./publish-day-states";

const ranges = [
  { startDate: "2026-12-06", endDate: "2026-12-19", publishedAt: "2026-12-05T16:00:00Z" },
  { startDate: "2026-12-13", endDate: "2026-12-26", publishedAt: "2026-12-12T16:05:00Z" },
];

describe("dayPublishStatus", () => {
  it("reads a day no publish covers as unpublished", () => {
    expect(dayPublishStatus("2026-12-27", ranges)).toEqual({
      state: "unpublished",
      firstPublishedAt: null,
    });
  });

  it("dates a day by its first publish", () => {
    expect(dayPublishStatus("2026-12-15", ranges)).toEqual({
      state: "published",
      firstPublishedAt: "2026-12-05T16:00:00Z",
    });
  });

  it("calls a day first published inside the highlight first", () => {
    const since = "2026-12-12T16:05:00Z";
    expect(dayPublishStatus("2026-12-15", ranges, since).state).toBe("published");
    expect(dayPublishStatus("2026-12-22", ranges, since)).toEqual({
      state: "first",
      firstPublishedAt: "2026-12-12T16:05:00Z",
    });
  });

  it("compares times as instants, whatever their format", () => {
    const offset = [
      { startDate: "2026-12-20", endDate: "2026-12-26", publishedAt: "2026-12-12T16:05:00+00:00" },
    ];
    expect(dayPublishStatus("2026-12-22", offset, "2026-12-12T16:05:00.000Z").state).toBe("first");
    expect(dayPublishStatus("2026-12-22", offset, "2026-12-12T16:06:00.000Z").state).toBe(
      "published",
    );
  });

  it("treats a range with no time as published before any highlight", () => {
    const untimed = [{ startDate: "2026-12-20", endDate: "2026-12-26" }];
    expect(dayPublishStatus("2026-12-22", untimed, "2026-12-12T00:00:00Z").state).toBe("published");
  });
});

const PUB: PublishStateDay = { state: "published", label: "Published" };
const NOT: PublishStateDay = { state: "unpublished", label: "Not published yet" };
const FIRST: PublishStateDay = { state: "first", label: "First published Dec 12" };
const days = (...parts: [PublishStateDay, number][]) =>
  parts.flatMap(([day, count]) => Array.from({ length: count }, () => day));

describe("buildPublishStateRuns", () => {
  it("draws nothing when every day is in one state", () => {
    expect(buildPublishStateRuns(days([NOT, 14]), NOT, NOT)).toEqual([]);
    expect(buildPublishStateRuns(days([PUB, 14]), null, null)).toEqual([]);
  });

  it("splits where the state changes, not at the week line", () => {
    const runs = buildPublishStateRuns(days([PUB, 11], [NOT, 3]), PUB, NOT);
    expect(runs.map(({ state, start, length }) => [state, start, length])).toEqual([
      ["published", 0, 11],
      ["unpublished", 11, 3],
    ]);
  });

  it("leaves an end open only when the run carries on past the view", () => {
    const open = buildPublishStateRuns(days([PUB, 7], [NOT, 7]), PUB, NOT);
    expect(open.map(({ openStart, openEnd }) => [openStart, openEnd])).toEqual([
      [true, false],
      [false, true],
    ]);
    const closed = buildPublishStateRuns(days([PUB, 7], [NOT, 7]), NOT, PUB);
    expect(closed.map(({ openStart, openEnd }) => [openStart, openEnd])).toEqual([
      [false, false],
      [false, false],
    ]);
    expect(buildPublishStateRuns(days([PUB, 7], [NOT, 7]), null, null)[0].openStart).toBe(false);
  });

  it("keeps three states and a one-day run", () => {
    const runs = buildPublishStateRuns(days([PUB, 4], [FIRST, 7], [NOT, 2], [PUB, 1]), PUB, PUB);
    expect(runs.map(({ state, length }) => [state, length])).toEqual([
      ["published", 4],
      ["first", 7],
      ["unpublished", 2],
      ["published", 1],
    ]);
    expect(runs[0].openStart).toBe(true);
    expect(runs[3].openEnd).toBe(true);
  });

  it("splits first-published days by the publish that first showed them", () => {
    const later: PublishStateDay = { state: "first", label: "First published Dec 13" };
    const runs = buildPublishStateRuns(days([FIRST, 7], [later, 7]), null, null);
    expect(runs.map(({ label }) => label)).toEqual([
      "First published Dec 12",
      "First published Dec 13",
    ]);
  });
});

describe("publishStateLabel", () => {
  it("names each state, dating a first publication where the organization is", () => {
    expect(publishStateLabel({ state: "unpublished", firstPublishedAt: null })).toBe(
      "Not published yet",
    );
    expect(
      publishStateLabel({ state: "published", firstPublishedAt: "2026-12-05T16:00:00Z" }),
    ).toBe("Published");
    const late = { state: "first" as const, firstPublishedAt: "2026-12-13T02:00:00Z" };
    expect(publishStateLabel(late, "America/Los_Angeles")).toBe("First published Dec 12");
    expect(publishStateLabel(late, "UTC")).toBe("First published Dec 13");
  });
});

describe("formatDayRun", () => {
  it("names days in a row by their ends", () => {
    expect(formatDayRun(["2026-12-21", "2026-12-20", "2026-12-22"])).toBe("Dec 20 - 22");
    expect(formatDayRun(["2026-12-31", "2027-01-01"])).toBe("Dec 31 - Jan 1");
    expect(formatDayRun(["2026-12-26"])).toBe("Dec 26");
  });

  it("names nothing for no days or days with a gap", () => {
    expect(formatDayRun([])).toBeNull();
    expect(formatDayRun(["2026-12-20", "2026-12-22"])).toBeNull();
  });
});
