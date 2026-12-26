import { describe, expect, it } from "vitest";
import { indexHelp, searchHelp } from "./search";
import type { HelpGroup } from "./types";

const groups: HelpGroup[] = [
  {
    title: "Schedule",
    summary: "What it covers.",
    pages: [
      {
        slug: "shift-requests",
        title: "Shift Requests",
        description: "Offer a shift or swap with a colleague.",
        blocks: [
          { type: "paragraph", runs: [{ text: "Ask for a change." }] },
          { type: "section", id: "making-a-request", text: "Making a request" },
          {
            type: "paragraph",
            runs: [
              { text: "Choose " },
              { text: "Swap", style: "bold" },
              { text: " (or drop it)." },
            ],
          },
          {
            type: "table",
            head: [[{ text: "Status" }], [{ text: "Meaning" }]],
            rows: [[[{ text: "Expired" }], [{ text: "Nobody answered" }]]],
          },
        ],
      },
      {
        slug: "alerts",
        title: "Alerts",
        description: "What happened, a line each, and a bell for a new one.",
        blocks: [],
      },
    ],
  },
];
const search = (typed: string) => searchHelp(indexHelp(groups), typed);

describe("searching help", () => {
  it("finds text in a page's sections, tables included", () => {
    expect(search("expired")).toEqual([
      expect.objectContaining({
        slug: "shift-requests",
        section: "making-a-request",
        context: "Shift Requests",
        title: "Making a request",
      }),
    ]);
  });

  it("needs every word that matters and ignores the small ones", () => {
    expect(search("swap colleague").map(({ section }) => section)).toEqual([undefined]);
    expect(search("how do i swap a shift?")).toHaveLength(2);
    expect(search("swap payroll")).toEqual([]);
  });

  it("puts a match in a title first", () => {
    expect(search("alerts")[0]).toMatchObject({ slug: "alerts", section: undefined });
    expect(search("making")[0]).toMatchObject({ title: "Making a request" });
  });

  it("marks the words found and leaves the rest as written", () => {
    const [match] = search("swap");
    expect(match.excerpt.filter((part) => part.isMatch).map((part) => part.text)).toContain("swap");
  });

  it("reads punctuation as text, not as a pattern", () => {
    expect(() => search("(or [drop* +")).not.toThrow();
    expect(search("   ")).toEqual([]);
  });
});
