import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DirectoryCertificationCards } from "@/components/staff/DirectoryCertificationCards";

/**
 * jsdom computes no layout, so equal heights themselves are proven in the
 * browser by e2e/stat-cards.spec.ts. This is the cheap canary for the one
 * mechanism that keeps breaking them: an interactive wrapper between the grid
 * track and the card, absorbing the stretch the card never passes on.
 */

describe("stat card stretch", () => {
  it("does not let the certification tile button impose a control height", () => {
    render(
      <DirectoryCertificationCards
        counts={[{ certificationId: 1, count: 4 }]}
        certifications={[
          { id: 1, orgId: "org-1", name: "Certified Nursing Assistant", abbr: "CNA", sortOrder: 0 },
        ]}
        certificationLabel="Certification"
        certifiedCount={4}
        uncertifiedCount={2}
        selectedCertification={[]}
        onSelectCertification={() => {}}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(1);

    for (const button of buttons) {
      // A default-size Button ships h-[var(--dg-btn-h-lg)] and centers its
      // child; both would strand the card at content height inside a taller row.
      expect(button.className).toContain("h-auto");
      expect(button.className).toContain("items-stretch");
    }

    for (const tile of document.querySelectorAll<HTMLElement>("[data-stat-card]")) {
      expect(tile.className).toContain("h-full");
    }
  });
});
