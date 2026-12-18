import { afterEach, describe, expect, it, vi } from "vitest";
import { dateFormatter } from "./date-formatter";
import { formatScheduleDayLabel, getIsoDateInTimeZone } from "./dates";

describe("dateFormatter", () => {
  afterEach(() => vi.restoreAllMocks());

  it("gives one formatter per set of options and time zone", () => {
    const utc = dateFormatter({ timeZone: "UTC", hour: "2-digit", hourCycle: "h23" });
    expect(dateFormatter({ timeZone: "UTC", hour: "2-digit", hourCycle: "h23" })).toBe(utc);

    const tokyo = dateFormatter({ timeZone: "Asia/Tokyo", hour: "2-digit", hourCycle: "h23" });
    expect(tokyo).not.toBe(utc);
    const at = new Date("2026-12-10T20:00:00.000Z");
    expect([utc.format(at), tokyo.format(at)]).toEqual(["20", "05"]);
  });

  it("builds no formatter for a day label it has already formatted", () => {
    const now = new Date("2026-12-10T20:00:00.000Z");
    formatScheduleDayLabel("2026-12-20", now, "America/Los_Angeles");
    const build = vi.spyOn(Intl, "DateTimeFormat");

    expect(formatScheduleDayLabel("2026-12-21", now, "America/Los_Angeles")).toBe("Mon, Dec 21");
    expect(getIsoDateInTimeZone(now, "America/Los_Angeles")).toBe("2026-12-10");
    expect(build).not.toHaveBeenCalled();
  });
});
