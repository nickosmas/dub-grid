import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { OverflowHint, isTruncated } from "@/components/ui/overflow-hint";

const FULL = "Memory Care and Rehabilitation East";

function sized(element: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(element, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(element, "clientWidth", { configurable: true, value: clientWidth });
  Object.defineProperty(element, "scrollHeight", { configurable: true, value: 16 });
  Object.defineProperty(element, "clientHeight", { configurable: true, value: 16 });
}

function openTooltipText() {
  return document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? null;
}

describe("isTruncated", () => {
  it("is true only when the text is wider or taller than its box", () => {
    const element = document.createElement("span");
    sized(element, 120, 120);
    expect(isTruncated(element)).toBe(false);
    sized(element, 180, 120);
    expect(isTruncated(element)).toBe(true);
    Object.defineProperty(element, "scrollWidth", { configurable: true, value: 120 });
    Object.defineProperty(element, "scrollHeight", { configurable: true, value: 40 });
    expect(isTruncated(element)).toBe(true);
    expect(isTruncated(null)).toBe(false);
  });
});

describe("OverflowHint", () => {
  it("shows the full text when it is cut off", async () => {
    const user = userEvent.setup();
    render(
      <OverflowHint content={FULL}>
        <span>{FULL}</span>
      </OverflowHint>,
    );
    const label = screen.getByText(FULL);
    sized(label, 240, 120);
    await user.hover(label);
    await waitFor(() => expect(openTooltipText()).toBe(FULL), { timeout: 2000 });
  });

  it("stays closed when the text fits", async () => {
    const user = userEvent.setup();
    render(
      <OverflowHint content={FULL}>
        <span>{FULL}</span>
      </OverflowHint>,
    );
    const label = screen.getByText(FULL);
    sized(label, 120, 120);
    await user.hover(label);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(openTooltipText()).toBeNull();
  });
});
