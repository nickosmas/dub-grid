import { readFileSync } from "node:fs";
import path from "node:path";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ActivityDetailsDialog } from "@/components/settings/ActivityLog";
import type { FullAuditLogEntry } from "@/types";

const entry: FullAuditLogEntry = {
  id: 1,
  orgId: "org-1",
  orgName: "Calm Haven",
  actorId: "actor-1",
  actorEmail: "nickosmas@outlook.com",
  actorName: "Nic Kosmas",
  action: "org.updated",
  resourceType: "organization",
  resourceId: "org-1",
  targetLabel: "Calm Haven",
  targetEmail: null,
  details: {
    changes: [{ field: "showShiftDetailHoverCards", label: "Hover cards", from: false, to: true }],
  },
  createdAt: "2026-09-02T10:21:00.000Z",
};

describe("ActivityDetailsDialog", () => {
  it("leads with the headline and one meta line, with no By or Affected boxes", () => {
    render(<ActivityDetailsDialog entry={entry} onClose={vi.fn()} />);

    const dialog = screen.getByRole("dialog", { name: "Activity details" });
    expect(dialog).toHaveClass("dg-activity-details-modal");
    const headline = within(dialog).getByRole("heading", { level: 2 });
    expect(headline).toHaveClass("dg-activity-details-headline");
    expect(within(dialog).getByText(/Sep 2, 2026, 10:21 AM UTC · By Nic Kosmas/)).toHaveClass(
      "dg-activity-details-meta",
    );
    expect(within(dialog).queryByText("Affected")).toBeNull();
    expect(within(dialog).queryByText("No additional details were recorded")).toBeNull();
  });

  it("reads a setting as a Setting | Before | After table named by its section", () => {
    render(<ActivityDetailsDialog entry={entry} onClose={vi.fn()} />);

    const table = screen.getByRole("table");
    const headers = within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);
    expect(headers[0]).toBe("Settings › Schedule Display");
    expect(headers.slice(1)).toEqual(["Before", "After"]);
    expect(within(table).getByText("On").tagName).toBe("MARK");
  });

  it("keeps the popup in one scroll, with no inner list height", () => {
    const css = readFileSync(path.resolve(__dirname, "../../../app/app-ui.css"), "utf8");
    const popup = css.slice(
      css.indexOf(".dg-activity-details {"),
      css.indexOf(".dg-activity-toolbar {"),
    );
    expect(popup).not.toMatch(/max-height/);
    expect(css).toMatch(
      /\.dg-activity-details-modal \.dg-scroll-overflow-cue\s*\{\s*display:\s*none;/,
    );
  });
});
