import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ScheduleStatCards } from "./DirectoryStatCards";

function renderCards(counts: number[]) {
  const onShowFilters = vi.fn();
  render(
    <ScheduleStatCards
      stats={{
        total: 40,
        fullTime: 40,
        partTime: 0,
        certified: 30,
        uncertified: 10,
        certifications: counts.map((count, index) => ({ certificationId: index + 1, count })),
        awayNow: 0,
        awayPlanned: 0,
        away: [],
        access: { linked: 0, invited: 0, not_invited: 0, no_email: 0 },
      }}
      certifications={counts.map((_, index) => ({
        id: index + 1,
        orgId: "org-1",
        name: `Certification ${index + 1}`,
        abbr: `C${index + 1}`,
        sortOrder: index,
      }))}
      certificationLabel="Certifications"
      showAccess={false}
      isAccessReady
      isEmploymentPressed={() => false}
      onToggleEmployment={vi.fn()}
      isCertificationPressed={() => false}
      onToggleCertification={vi.fn()}
      isAccessPressed={() => false}
      onToggleAccess={vi.fn()}
      isAwayPressed={false}
      onToggleAway={vi.fn()}
      onOpenPerson={vi.fn()}
      onShowFilters={onShowFilters}
    />,
  );
  return { onShowFilters };
}

describe("the certifications card", () => {
  it("lists only what someone holds", () => {
    renderCards([3, 0, 2, 1, 1, 1]);
    expect(screen.getByRole("button", { name: "C1, 3 people" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "C2, 0 people" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "C6, 1 person" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more in Filter/ })).not.toBeInTheDocument();
  });

  it("stays six rows with many, and opens the filters for the rest", async () => {
    const { onShowFilters } = renderCards([3, 2, 2, 1, 1, 1, 1, 1]);
    expect(screen.getAllByRole("button", { name: /^(C\d|Not certified),/ })).toHaveLength(5);
    await userEvent.click(screen.getByRole("button", { name: "4 more in Filter" }));
    expect(onShowFilters).toHaveBeenCalledOnce();
  });
});
