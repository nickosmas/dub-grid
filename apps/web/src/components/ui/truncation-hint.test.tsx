import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { TruncationHint, isTruncated } from "@/components/ui/truncation-hint";

function openTooltipText() {
  return document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? null;
}

function sized(el: HTMLElement, scroll: [number, number], client: [number, number]) {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scroll[0] });
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: scroll[1] });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: client[0] });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: client[1] });
}

describe("isTruncated", () => {
  it("reads an ellipsis and a line clamp, and nothing when the text fits", () => {
    const el = document.createElement("span");
    sized(el, [200, 20], [120, 20]);
    expect(isTruncated(el)).toBe(true);
    sized(el, [120, 60], [120, 40]);
    expect(isTruncated(el)).toBe(true);
    sized(el, [120, 20], [120, 20]);
    expect(isTruncated(el)).toBe(false);
    expect(isTruncated(null)).toBe(false);
  });
});

describe("TruncationHint", () => {
  it("shows the full value when the text is cut off", async () => {
    const user = userEvent.setup();
    render(
      <TruncationHint content="Maria Lopez-Fernandez">
        <span>Maria Lopez-Fern…</span>
      </TruncationHint>,
    );
    const text = screen.getByText("Maria Lopez-Fern…");
    sized(text, [200, 20], [120, 20]);
    await user.hover(text);
    await waitFor(() => expect(openTooltipText()).toBe("Maria Lopez-Fernandez"), {
      timeout: 2000,
    });
  });

  it("stays closed when the text fits", async () => {
    const user = userEvent.setup();
    render(
      <TruncationHint content="Maria">
        <span>Maria</span>
      </TruncationHint>,
    );
    const text = screen.getByText("Maria");
    sized(text, [60, 20], [60, 20]);
    await user.hover(text);
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(openTooltipText()).toBeNull();
  });
});
