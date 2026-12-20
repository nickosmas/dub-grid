import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SpanTabs } from "@/components/ui/span-tabs";

const ITEMS = [
  { value: "pending", label: "Waiting for a manager" },
  { value: "history", label: "History" },
] as const;

function renderTabs() {
  render(<SpanTabs aria-label="Requests" items={[...ITEMS]} value="pending" onChange={vi.fn()} />);
}

function setWidths(label: string, scrollWidth: number, clientWidth: number) {
  const el = screen.getByText(label);
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
  return el;
}

function openTooltipText() {
  return document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? null;
}

describe("SpanTabs labels", () => {
  it("shows a cut-off label in full on hover", async () => {
    const user = userEvent.setup();
    renderTabs();
    const label = setWidths("Waiting for a manager", 180, 90);
    await user.hover(label);
    await waitFor(() => expect(openTooltipText()).toBe("Waiting for a manager"), {
      timeout: 2000,
    });
  });

  it("keeps a label that fits free of a tooltip", async () => {
    const user = userEvent.setup();
    renderTabs();
    const label = setWidths("History", 50, 50);
    await user.hover(label);
    await new Promise((r) => setTimeout(r, 700));
    expect(openTooltipText()).toBeNull();
  });

  it("names each segment by its full label", () => {
    renderTabs();
    expect(screen.getByRole("button", { name: "Waiting for a manager" })).toBeInTheDocument();
  });
});
