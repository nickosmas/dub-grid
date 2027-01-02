import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScheduleStatCards } from "@/components/staff/DirectoryStatCards";
import { summarizeSchedule } from "@/components/staff/directory-stats";

/**
 * jsdom computes no layout, so equal heights themselves are proven in the
 * browser by e2e/stat-cards.spec.ts. This is the cheap canary for the one
 * mechanism that keeps breaking them: an interactive wrapper between the grid
 * track and the card, absorbing the stretch the card never passes on.
 */

describe("stat card stretch", () => {
  it("lays every directory card straight on the grid", () => {
    const certifications = [
      { id: 1, orgId: "org-1", name: "Certified Nursing Assistant", abbr: "CNA", sortOrder: 0 },
    ];
    const { getByTestId } = render(
      <ScheduleStatCards
        stats={summarizeSchedule({
          employees: [],
          awayEmployees: [],
          certifications,
          hasPendingInvite: () => false,
        })}
        certifications={certifications}
        certificationLabel="Certifications"
        showAccess
        isAccessReady
        isEmploymentPressed={() => false}
        onToggleEmployment={() => {}}
        isCertificationPressed={() => false}
        onToggleCertification={() => {}}
        isAccessPressed={() => false}
        onToggleAccess={() => {}}
        isAwayPressed={false}
        onToggleAway={() => {}}
        onOpenPerson={() => {}}
        onShowFilters={() => {}}
      />,
    );

    const grid = getByTestId("directory-stat-cards");
    expect(grid.className).toContain("grid");
    const cards = document.querySelectorAll<HTMLElement>("[data-stat-card]");
    expect(cards).toHaveLength(4);
    for (const card of cards) {
      expect(card.parentElement).toBe(grid);
      expect(card.className).not.toMatch(/\bh-|self-/);
    }
  });
});
