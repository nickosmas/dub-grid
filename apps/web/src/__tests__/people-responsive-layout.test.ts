import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const webSrc = existsSync(path.resolve(process.cwd(), "apps/web/src"))
  ? path.resolve(process.cwd(), "apps/web/src")
  : path.resolve(process.cwd(), "src");

describe("People responsive layout", () => {
  it("keeps every primary toolbar control reachable without an outer scroller", () => {
    const members = readFileSync(
      path.join(webSrc, "components", "staff", "MembersSection.tsx"),
      "utf8",
    );

    expect(members).toContain('data-testid="people-toolbar"');
    expect(members).toContain('className="dg-toolbar-type dg-field-raised flex flex-wrap');
    expect(members).toContain("flex-[1_1_160px] max-md:basis-full");
    expect(members).toContain("<ScrollableTabs");
    expect(members).not.toMatch(/data-testid="people-toolbar"[\s\S]{0,180}overflow-x-auto/);
  });

  it("keeps all People columns in stable-width horizontal tables", () => {
    const members = readFileSync(
      path.join(webSrc, "components", "staff", "MembersSection.tsx"),
      "utf8",
    );
    const rows = readFileSync(
      path.join(webSrc, "components", "staff", "StaffTableRow.tsx"),
      "utf8",
    );

    // Widths and the width below which a table scrolls come from
    // roster-columns.ts, measured against the table's own scroller.
    expect(members.match(/minWidth: \w+Layout\.minWidth/g)).toHaveLength(3);
    expect(members.match(/@container overflow-x-auto/g)).toHaveLength(2);
    expect(members).not.toContain("min-w-[1280px]");
    expect(members.match(/showScrollCues/g)).toHaveLength(2);
    expect(members).not.toMatch(/<TableHead className="hidden[^\n]+(?:md|lg):table-cell/);
    expect(rows).not.toMatch(/(?:tableClassName|gridClassName)="[^"]*\bhidden\b/);
  });
});
