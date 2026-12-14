import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OrganizationChoices, matchesOrganization } from "@/app/(app)/login/OrganizationChoices";

const TEN = [
  ["Calm Haven", "calmhaven"],
  ["Maple Grove Care", "maplegrove"],
  ["Harbor Health Center", "harbor-health"],
  ["Sunrise Senior Living", "sunrise-senior"],
  ["Evergreen Care Home", "evergreen-care"],
  ["Mountain View Hospice", "mountain-view"],
  ["Pacific Wellness Group", "pacific-wellness"],
  ["Willow Creek Rehab", "willowcreek"],
  ["Cedar Ridge Assisted Living", "cedar-ridge"],
  ["Brookside Memory Care", "brookside"],
].map(([name, slug]) => ({ name: name!, slug: slug! }));

function setup(count: number) {
  const onChoose = vi.fn();
  const onForget = vi.fn();
  render(
    <OrganizationChoices
      organizations={TEN.slice(0, count)}
      baseDomain="dubgrid.com"
      onChoose={onChoose}
      onForget={onForget}
    />,
  );
  return { onChoose, onForget };
}

function rowNames(): string[] {
  const list = screen.queryByRole("list", { name: "Your organizations" });
  if (!list) return [];
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.querySelector(".dg-org-choices__name")?.textContent ?? "");
}

describe("OrganizationChoices", () => {
  it("lists up to three with no Show all and no filter", () => {
    setup(3);
    expect(rowNames()).toEqual(["Calm Haven", "Maple Grove Care", "Harbor Health Center"]);
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("shows the three most recent, then Show all opens the rest", () => {
    setup(10);
    expect(rowNames()).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Show all 10 organizations" }));

    expect(rowNames()).toHaveLength(10);
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
    expect(document.querySelector(".dg-org-choices--scroll")).not.toBeNull();
  });

  it("adds a filter only past five, matching names and domains", () => {
    setup(5);
    fireEvent.click(screen.getByRole("button", { name: "Show all 5 organizations" }));
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("filters the opened list and opens the only match on Enter", () => {
    const { onChoose } = setup(10);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10 organizations" }));
    const filter = screen.getByRole("searchbox", { name: "Find an organization" });

    fireEvent.change(filter, { target: { value: "care" } });
    expect(rowNames()).toEqual([
      "Maple Grove Care",
      "Evergreen Care Home",
      "Brookside Memory Care",
    ]);

    fireEvent.change(filter, { target: { value: "WILLOW" } });
    fireEvent.keyDown(filter, { key: "Enter" });
    expect(onChoose).toHaveBeenCalledWith("willowcreek");
  });

  it("says when nothing matches and points to the domain", () => {
    setup(10);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10 organizations" }));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "oak" } });

    expect(rowNames()).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("None of your organizations match");
  });

  it("forgets a row from the opened list", () => {
    const { onForget } = setup(10);
    fireEvent.click(screen.getByRole("button", { name: "Show all 10 organizations" }));
    fireEvent.click(screen.getByRole("button", { name: "Forget Brookside Memory Care" }));
    expect(onForget).toHaveBeenCalledWith("brookside");
  });
});

describe("matchesOrganization", () => {
  it("matches a name or a domain, ignoring case and spaces around", () => {
    const org = { name: "Harbor Health Center", slug: "harbor-health" };
    expect(matchesOrganization(org, " health ")).toBe(true);
    expect(matchesOrganization(org, "r-he")).toBe(true);
    expect(matchesOrganization(org, "")).toBe(true);
    expect(matchesOrganization(org, "oak")).toBe(false);
  });
});
