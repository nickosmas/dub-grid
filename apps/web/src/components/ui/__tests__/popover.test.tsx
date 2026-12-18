import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Popover, PopoverContent } from "@/components/ui/popover";

function makeAnchor(): HTMLDivElement {
  const anchor = document.createElement("div");
  Object.defineProperty(anchor, "getBoundingClientRect", {
    value: () =>
      ({
        x: 120,
        y: 80,
        top: 80,
        left: 120,
        bottom: 108,
        right: 168,
        width: 48,
        height: 28,
        toJSON: () => ({}),
      }) as DOMRect,
  });
  document.body.appendChild(anchor);
  return anchor;
}

describe("ui/popover", () => {
  it("renders controlled content in a portal with an external anchor and card outline", async () => {
    const anchor = makeAnchor();
    const { container, rerender } = render(
      <Popover open>
        <PopoverContent anchor={anchor} card>
          <div>Popover body</div>
        </PopoverContent>
      </Popover>,
    );

    expect(container).not.toHaveTextContent("Popover body");
    expect(screen.getByText("Popover body")).toBeInTheDocument();
    expect(
      screen.getByText("Popover body").closest('[data-slot="popover-content"]')?.parentElement,
    ).toHaveStyle({ zIndex: "10020" });
    const popup = screen
      .getByText("Popover body")
      .closest<HTMLElement>('[data-slot="popover-content"]');
    expect(popup?.style).toMatchObject({ backgroundColor: "transparent", boxShadow: "none" });
    expect(popup?.querySelector('[data-slot="card-outline"] path')).not.toBeNull();
    expect(popup?.querySelector('[data-slot="popover-arrow"]')).toHaveStyle({
      visibility: "hidden",
    });

    rerender(
      <Popover open={false}>
        <PopoverContent anchor={anchor} card>
          <div>Popover body</div>
        </PopoverContent>
      </Popover>,
    );

    await waitFor(() => {
      expect(screen.queryByText("Popover body")).not.toBeInTheDocument();
    });
  });
});
