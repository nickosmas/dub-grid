import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Button } from "@/components/Button";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";

const REASON = "These days have passed, so their drafts can't be published.";

function openTooltipText() {
  return document.querySelector('[data-slot="tooltip-content"]')?.textContent ?? null;
}

describe("Hint on a disabled button", () => {
  it("keeps the button focusable and announced as disabled", () => {
    render(
      <Hint content={hint(REASON)}>
        <Button type="button" disabled onClick={vi.fn()}>
          Publish
        </Button>
      </Hint>,
    );
    const publish = screen.getByRole("button", { name: "Publish" });
    expect(publish).not.toHaveAttribute("disabled");
    expect(publish).toHaveAttribute("aria-disabled", "true");
    publish.focus();
    expect(publish).toHaveFocus();
  });

  it("gives screen readers the reason as the button's description", () => {
    render(
      <Hint content={hint(REASON)}>
        <Button type="button" disabled aria-describedby="other-note">
          Publish
        </Button>
      </Hint>,
    );
    const publish = screen.getByRole("button", { name: "Publish" });
    expect(publish).toHaveAccessibleDescription(REASON);
    expect(publish.getAttribute("aria-describedby")).toMatch(/^other-note /);
  });

  it("opens its hint on keyboard focus", async () => {
    const user = userEvent.setup();
    render(
      <Hint content={hint(REASON)}>
        <Button type="button" disabled>
          Publish
        </Button>
      </Hint>,
    );
    await user.tab();
    expect(screen.getByRole("button", { name: "Publish" })).toHaveFocus();
    await waitFor(() => expect(openTooltipText()).toBe(REASON));
  });

  it("opens its hint on hover", async () => {
    const user = userEvent.setup();
    render(
      <MaybeHint content={REASON}>
        <button type="button" disabled>
          Publish
        </button>
      </MaybeHint>,
    );
    await user.hover(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(openTooltipText()).toBe(REASON), { timeout: 2000 });
  });

  it("does not act on click, Enter, Space or a form's submit", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const onParentClick = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <div onClick={onParentClick}>
          <Hint content={hint(REASON)}>
            <Button type="submit" disabled onClick={onClick}>
              Publish
            </Button>
          </Hint>
        </div>
      </form>,
    );
    const publish = screen.getByRole("button", { name: "Publish" });
    await user.click(publish);
    publish.focus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    fireEvent.click(publish);
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("leaves an enabled button natively enabled and acting", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Hint content={hint("Save all draft changes to the live schedule")}>
        <Button type="button" onClick={onClick}>
          Publish
        </Button>
      </Hint>,
    );
    const publish = screen.getByRole("button", { name: "Publish" });
    expect(publish).not.toHaveAttribute("aria-disabled");
    await user.click(publish);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("stays natively disabled with no hint to show", () => {
    render(
      <MaybeHint content={null}>
        <Button type="button" disabled>
          Publish
        </Button>
      </MaybeHint>,
    );
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
  });
});
