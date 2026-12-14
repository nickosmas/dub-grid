import { describe, expect, it } from "vitest";
import {
  RECENT_ORGS_LIMIT,
  parseRecentOrganizations,
  withRecentOrganization,
  withoutRecentOrganization,
} from "@/lib/recent-organizations";

describe("parseRecentOrganizations", () => {
  it("reads a stored list in order", () => {
    const raw = JSON.stringify([
      { slug: "calmhaven", name: "Calm Haven" },
      { slug: "maplegrove", name: "Maple Grove Care" },
    ]);
    expect(parseRecentOrganizations(raw)).toEqual([
      { slug: "calmhaven", name: "Calm Haven" },
      { slug: "maplegrove", name: "Maple Grove Care" },
    ]);
  });

  it("drops anything that isn't a list of real domains", () => {
    expect(parseRecentOrganizations(null)).toEqual([]);
    expect(parseRecentOrganizations("not json")).toEqual([]);
    expect(parseRecentOrganizations(JSON.stringify({ slug: "calmhaven" }))).toEqual([]);
    expect(
      parseRecentOrganizations(
        JSON.stringify([
          { slug: "evil.example.com", name: "Evil" },
          { slug: "UPPER", name: "Upper" },
          { slug: 42, name: "Number" },
          null,
          { slug: "calmhaven", name: "Calm Haven" },
        ]),
      ),
    ).toEqual([{ slug: "calmhaven", name: "Calm Haven" }]);
  });

  it("falls back to the domain for a missing name, and caps a long one", () => {
    const [missing, long] = parseRecentOrganizations(
      JSON.stringify([{ slug: "calmhaven" }, { slug: "long", name: "x".repeat(500) }]),
    );
    expect(missing).toEqual({ slug: "calmhaven", name: "calmhaven" });
    expect(long?.name).toHaveLength(120);
  });

  it("keeps the first of a repeated domain and at most the limit", () => {
    const raw = JSON.stringify(
      ["a", "b", "a", "c", "d", "e", "f", "g"].map((slug) => ({ slug, name: slug })),
    );
    expect(parseRecentOrganizations(raw).map((org) => org.slug)).toEqual(["a", "b", "c", "d", "e"]);
    expect(RECENT_ORGS_LIMIT).toBe(5);
  });
});

describe("withRecentOrganization", () => {
  const list = ["a", "b", "c", "d", "e"].map((slug) => ({ slug, name: slug }));

  it("moves a signed-in organization to the front without repeating it", () => {
    expect(withRecentOrganization(list, { slug: "c", name: "C" }).map((o) => o.slug)).toEqual([
      "c",
      "a",
      "b",
      "d",
      "e",
    ]);
  });

  it("drops the oldest past the limit", () => {
    expect(withRecentOrganization(list, { slug: "f", name: "F" }).map((o) => o.slug)).toEqual([
      "f",
      "a",
      "b",
      "c",
      "d",
    ]);
  });
});

describe("withoutRecentOrganization", () => {
  it("forgets one organization and keeps the order of the rest", () => {
    const list = ["a", "b", "c"].map((slug) => ({ slug, name: slug }));
    expect(withoutRecentOrganization(list, "b").map((o) => o.slug)).toEqual(["a", "c"]);
  });
});
