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
    const slugs = ["a", "b", "a", ...Array.from({ length: 12 }, (_, i) => `org-${i}`)];
    const raw = JSON.stringify(slugs.map((slug) => ({ slug, name: slug })));
    const parsed = parseRecentOrganizations(raw).map((org) => org.slug);
    expect(RECENT_ORGS_LIMIT).toBe(10);
    expect(parsed).toHaveLength(10);
    expect(parsed.slice(0, 3)).toEqual(["a", "b", "org-0"]);
  });
});

describe("withRecentOrganization", () => {
  const list = Array.from({ length: 10 }, (_, i) => ({ slug: `org-${i}`, name: `Org ${i}` }));

  it("moves a signed-in organization to the front without repeating it", () => {
    const next = withRecentOrganization(list, { slug: "org-4", name: "Org 4" });
    expect(next.map((o) => o.slug).slice(0, 3)).toEqual(["org-4", "org-0", "org-1"]);
    expect(next).toHaveLength(10);
  });

  it("drops the oldest past the limit", () => {
    const next = withRecentOrganization(list, { slug: "new", name: "New" });
    expect(next[0]?.slug).toBe("new");
    expect(next).toHaveLength(10);
    expect(next.map((o) => o.slug)).not.toContain("org-9");
  });
});

describe("withoutRecentOrganization", () => {
  it("forgets one organization and keeps the order of the rest", () => {
    const list = ["a", "b", "c"].map((slug) => ({ slug, name: slug }));
    expect(withoutRecentOrganization(list, "b").map((o) => o.slug)).toEqual(["a", "c"]);
  });
});
