import { describe, expect, it } from "vitest";
import {
  buildRequestSearchSuggestions,
  parseRequestSearch,
  searchRequests,
  suggestRequestSearch,
} from "./request-search";
import type { SectionableRequest } from "./shift-request-sections";

// A Monday, so the weekend ahead is the 26th and 27th.
const TODAY = "2026-12-21";

type Row = SectionableRequest & { names: string[] };
let nextId = 0;
const req = (over: Partial<Row>): Row => ({
  id: `r${(nextId += 1)}`,
  type: "calloff",
  status: "pending_approval",
  requesterEmpId: "e1",
  requesterName: "Kenneth Crawford",
  requesterShiftDate: "2026-12-22",
  targetEmpId: null,
  targetName: null,
  targetShiftDate: null,
  createdAt: "2026-12-20T12:00:00Z",
  names: ["Day Shift", "Skilled Nursing", "Sick"],
  ...over,
});

const kenneth = req({});
const swap = req({
  type: "swap",
  status: "open",
  requesterEmpId: "e2",
  requesterName: "Janet Morrison",
  requesterShiftDate: "2026-12-24",
  targetEmpId: "e3",
  targetName: "Diane Patterson",
  targetShiftDate: "2026-12-26",
  names: ["Evening Shift", "Day Shift", "Sheltered Care"],
});
const past = req({
  type: "pickup",
  status: "approved",
  requesterEmpId: "e4",
  requesterName: "Maria Smith-Jones",
  requesterShiftDate: "2025-12-24",
  names: ["Night Shift", "Memory Care"],
});
const march = req({ requesterName: "Una O'Brien", requesterShiftDate: "2026-03-06" });
const rows = [kenneth, swap, past, march];

const find = (search: string, today = TODAY) =>
  searchRequests(rows, parseRequestSearch(search, today), (row) => row.names);

describe("searchRequests", () => {
  it("keeps everything while nothing is typed", () => {
    expect(find("  ")).toEqual(rows);
  });

  it.each<[string, Row[]]>([
    // People, by the start of any part of their name, on either side.
    ["ken", [kenneth]],
    ["PATTERSON diane", [swap]],
    ["jones", [past]],
    ["o\u2019brien", [march]],
    ["ennet", []],
    // Every name word in one person's name: Janet swapped with Diane Patterson.
    ["janet patterson", []],
    // Kinds.
    ["call-offs", [kenneth, march]],
    ["called off", [kenneth, march]],
    ["swap", [swap]],
    ["pick up", [past]],
    // Days, on either shift of a swap.
    ["tomorrow", [kenneth]],
    ["dec 24", [swap, past]],
    ["December 24th, 2026", [swap]],
    ["24 dec", [swap, past]],
    ["12/24", [swap, past]],
    ["12/24/25", [past]],
    ["2026-12-22", [kenneth]],
    ["this weekend", [swap]],
    ["this week", [kenneth, swap]],
    ["next week", []],
    ["christmas eve", [swap, past]],
    ["thursday", [swap]],
    ["last tuesday", []],
    ["this tuesday", [kenneth]],
    ["december 2025", [past]],
    // A month and a name begin the same way: both.
    ["mar", [past, march]],
    // Shifts, areas, absences and where it stands.
    ["evening", [swap]],
    ["memory care", [past]],
    ["sick", [kenneth, march]],
    ["approved", [past]],
    ["waiting", [kenneth, swap, march]],
    // Together, with the words people put between.
    ["kenneth's", [kenneth]],
    ["Kenneth call-off", [kenneth]],
    ["diane swap on dec 24", [swap]],
    ["kenneth swap", []],
    ["evening shift this weekend", [swap]],
  ])("%s", (search, expected) => {
    expect(find(search)).toEqual(expected);
  });

  it("reads the weekend ending today on a Sunday", () => {
    expect(find("this weekend", "2026-12-27")).toEqual([swap]);
    expect(find("next weekend", TODAY)).toEqual([]);
  });

  it("finds nothing for a date that does not exist", () => {
    expect(find("feb 30")).toEqual([]);
  });
});

describe("suggestRequestSearch", () => {
  const known = ["Kenneth Crawford", "Diane Patterson", "Evening Shift"];

  it("offers the closest name and keeps the rest", () => {
    expect(suggestRequestSearch("Kennth", known, TODAY)).toBe("Kenneth");
    expect(suggestRequestSearch("patersen swap", known, TODAY)).toBe("Patterson swap");
    expect(suggestRequestSearch("evning tomorrow", known, TODAY)).toBe("Evening tomorrow");
  });

  it("offers nothing when no name is close, or every word is known", () => {
    expect(suggestRequestSearch("zzzzzz", known, TODAY)).toBeNull();
    expect(suggestRequestSearch("kenneth swap", known, TODAY)).toBeNull();
  });
});

describe("buildRequestSearchSuggestions", () => {
  it("offers only what finds a waiting request, and who waits on you most", () => {
    const second = req({ requesterShiftDate: "2026-12-23" });
    expect(
      buildRequestSearchSuggestions([kenneth, second, swap], [kenneth, second, swap], TODAY),
    ).toEqual({
      when: ["Tomorrow", "This weekend", "Christmas Eve"],
      kinds: ["Call-offs", "Swaps"],
      people: [
        { employeeId: "e1", name: "Kenneth Crawford", count: 2 },
        { employeeId: "e2", name: "Janet Morrison", count: 1 },
      ],
    });
  });
});
