import { describe, expect, it } from "vitest";
import { formatActivityTimestamp } from "./activity-log-utils";
import {
  buildPublishStateRuns,
  dayPublishStatus,
  formatDayList,
  formatDayRun,
  formatPublishHistoryStamp,
  withStamp,
  type PublishedRangeStamp,
  type PublishStateDay,
} from "./publish-day-states";

const MARIA = "user-maria";
const JOHN = "user-john";
const names: Record<string, string> = { [MARIA]: "Maria Lopez", [JOHN]: "John Lee", me: "you" };
const format = { timeZone: "UTC", nameOf: (id: string) => names[id] ?? null };

const ranges: PublishedRangeStamp[] = [
  {
    startDate: "2026-12-06",
    endDate: "2026-12-19",
    publishedAt: "2026-12-05T16:00:00Z",
    publishedBy: MARIA,
  },
  {
    startDate: "2026-12-13",
    endDate: "2026-12-26",
    publishedAt: "2026-12-12T16:05:00Z",
    publishedBy: JOHN,
  },
];

describe("dayPublishStatus", () => {
  it("reads a day no publish covers as unpublished", () => {
    expect(dayPublishStatus("2026-12-27", ranges)).toEqual({
      state: "unpublished",
      firstPublishedAt: null,
      first: null,
      latest: null,
      republished: false,
    });
  });

  it("keeps the first and the latest publish of a republished day", () => {
    expect(dayPublishStatus("2026-12-15", ranges)).toEqual({
      state: "published",
      firstPublishedAt: "2026-12-05T16:00:00Z",
      first: { publishedAt: "2026-12-05T16:00:00Z", publishedBy: MARIA },
      latest: { publishedAt: "2026-12-12T16:05:00Z", publishedBy: JOHN },
      republished: true,
    });
    expect(dayPublishStatus("2026-12-08", ranges).republished).toBe(false);
  });

  it("calls a day first published inside the highlight first", () => {
    const since = "2026-12-12T16:05:00Z";
    expect(dayPublishStatus("2026-12-15", ranges, since).state).toBe("published");
    expect(dayPublishStatus("2026-12-22", ranges, since).state).toBe("first");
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

  it("treats a range with no time as published before any other", () => {
    const untimed = [
      { startDate: "2026-12-20", endDate: "2026-12-26", publishedAt: "2026-12-12T00:00:00Z" },
      { startDate: "2026-12-20", endDate: "2026-12-26" },
    ];
    const status = dayPublishStatus("2026-12-22", untimed, "2026-12-12T00:00:00Z");
    expect(status.state).toBe("published");
    expect(status.first?.publishedAt).toBeNull();
    expect(status.latest?.publishedAt).toBe("2026-12-12T00:00:00Z");
  });
});

function week(
  startDay: number,
  count: number,
  dayRanges: PublishedRangeStamp[],
  draftDays: number[] = [],
  since: string | null = null,
): PublishStateDay[] {
  return Array.from({ length: count }, (_, index) => {
    const dateKey = `2026-12-${String(startDay + index).padStart(2, "0")}`;
    return {
      dateKey,
      status: dayPublishStatus(dateKey, dayRanges, since),
      hasDraft: draftDays.includes(startDay + index),
    };
  });
}

const byMaria: PublishedRangeStamp = {
  startDate: "2026-12-13",
  endDate: "2026-12-19",
  publishedAt: "2026-12-12T15:40:00Z",
  publishedBy: MARIA,
};

describe("buildPublishStateRuns", () => {
  it("leaves out days nobody published that hold no draft", () => {
    expect(buildPublishStateRuns(week(13, 14, [byMaria]), null, null, format)).toEqual([]);
  });

  it("marks days nobody published once they hold a draft", () => {
    const runs = buildPublishStateRuns(week(13, 14, [byMaria], [22]), null, null, format);
    expect(runs.map(({ state, label, start, length }) => [state, label, start, length])).toEqual([
      ["published", "Published Dec 12, 3:40 PM · Maria Lopez", 0, 7],
      ["unpublished", "Not published yet", 7, 7],
    ]);
  });

  it("draws nothing when no day is published", () => {
    expect(buildPublishStateRuns(week(13, 14, [], [14]), null, null, format)).toEqual([]);
  });

  it("says Republished, with the first publish on hover, when every day went out before", () => {
    const again = { ...byMaria, publishedAt: "2026-12-14T09:10:00Z", publishedBy: JOHN };
    const [run] = buildPublishStateRuns(week(13, 14, [byMaria, again], [20]), null, null, format);
    expect(run.label).toBe("Republished Dec 14, 9:10 AM · John Lee");
    expect(run.details).toEqual(["First published Dec 12, 3:40 PM · Maria Lopez"]);
  });

  it("says Last published, listing each publish's days, when days went out at different times", () => {
    const partial: PublishedRangeStamp = {
      startDate: "2026-12-16",
      endDate: "2026-12-19",
      publishedAt: "2026-12-14T09:10:00Z",
      publishedBy: JOHN,
    };
    const [run] = buildPublishStateRuns(week(13, 14, [byMaria, partial], [20]), null, null, format);
    expect(run.label).toBe("Last published Dec 14, 9:10 AM · John Lee");
    expect(run.details).toEqual([
      "Dec 16 - 19: Republished Dec 14, 9:10 AM · John Lee",
      "Dec 13 - 15: Published Dec 12, 3:40 PM · Maria Lopez",
    ]);
  });

  it("says Last published when one publish showed some days again and some for the first time", () => {
    const early: PublishedRangeStamp = { ...byMaria, endDate: "2026-12-15" };
    const later = { ...byMaria, publishedAt: "2026-12-14T09:10:00Z", publishedBy: JOHN };
    const [run] = buildPublishStateRuns(week(13, 14, [early, later], [20]), null, null, format);
    expect(run.label).toBe("Last published Dec 14, 9:10 AM · John Lee");
    expect(run.details).toEqual([
      "Dec 13 - 15: First published Dec 12, 3:40 PM · Maria Lopez",
      "Dec 16 - 19: First published Dec 14, 9:10 AM · John Lee",
    ]);
  });

  it("splits first-published days by the publish that first showed them", () => {
    const later: PublishedRangeStamp = {
      startDate: "2026-12-20",
      endDate: "2026-12-26",
      publishedAt: "2026-12-13T10:00:00Z",
      publishedBy: JOHN,
    };
    const runs = buildPublishStateRuns(
      week(13, 14, [byMaria, later], [], "2026-12-12T00:00:00Z"),
      null,
      null,
      format,
    );
    expect(runs.map(({ label }) => label)).toEqual([
      "First published Dec 12, 3:40 PM · Maria Lopez",
      "First published Dec 13, 10:00 AM · John Lee",
    ]);
  });

  it("leaves an end open only when the run carries on past the view", () => {
    const days = week(13, 14, [byMaria], [22]);
    const published = { status: dayPublishStatus("2026-12-13", [byMaria]) };
    const unpublished = { status: dayPublishStatus("2026-12-30", [byMaria]) };
    const open = buildPublishStateRuns(days, published, unpublished, format);
    expect(open.map(({ openStart, openEnd }) => [openStart, openEnd])).toEqual([
      [true, false],
      [false, true],
    ]);
    const closed = buildPublishStateRuns(days, unpublished, published, format);
    expect(closed.map(({ openStart, openEnd }) => [openStart, openEnd])).toEqual([
      [false, false],
      [false, false],
    ]);
  });

  it("draws one Published bracket per side of an empty gap, never alone", () => {
    const after: PublishedRangeStamp = {
      ...byMaria,
      startDate: "2026-12-24",
      endDate: "2026-12-26",
    };
    expect(buildPublishStateRuns(week(13, 14, [byMaria, after]), null, null, format)).toEqual([]);
  });
});

describe("withStamp", () => {
  it("names the viewer You and leaves out what isn't known", () => {
    const stamp = { publishedAt: "2026-12-13T02:00:00Z", publishedBy: "me" };
    expect(withStamp("Published", stamp, format)).toBe("Published Dec 13, 2:00 AM · You");
    expect(withStamp("Published", stamp, { timeZone: "America/Los_Angeles" })).toBe(
      "Published Dec 12, 6:00 PM",
    );
    expect(withStamp("Published", { publishedAt: null, publishedBy: null })).toBe("Published");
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

describe("formatDayList", () => {
  it("names each stretch of days", () => {
    expect(formatDayList(["2026-12-18", "2026-12-13", "2026-12-14", "2026-12-15"])).toBe(
      "Dec 13 - 15, Dec 18",
    );
  });
});

describe("formatPublishHistoryStamp", () => {
  const now = new Date("2027-01-01T07:30:00Z");

  it("reads in the organization's time zone, as the tooltip does", () => {
    const at = "2026-12-20T08:23:00Z";
    expect(formatPublishHistoryStamp(at, "America/Los_Angeles", now)).toBe("Dec 20, 12:23 AM");
    expect(formatPublishHistoryStamp(at, "Etc/GMT+12", now)).toBe("Dec 19, 8:23 PM");
    expect(formatActivityTimestamp(at, "Etc/GMT+12")).toMatch(/^Dec 19, 2026, 8:23 PM/);
  });

  it("names the year once the organization is in another one", () => {
    const at = "2026-12-20T08:23:00Z";
    expect(formatPublishHistoryStamp(at, "UTC", now)).toBe("Dec 20, 2026, 8:23 AM");
  });

  it("falls back to UTC, as the tooltip does", () => {
    expect(formatPublishHistoryStamp("2027-01-01T06:05:00Z", null, now)).toBe("Jan 1, 6:05 AM");
  });
});
