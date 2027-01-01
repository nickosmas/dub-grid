import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import PrintOptionsModal from "@/components/PrintOptionsModal";
import type { PrintConfig } from "@/components/print-config";
import type { FocusArea } from "@/types";

const focusAreas: FocusArea[] = [
  { id: 1, orgId: "org-1", name: "North", sortOrder: 1, departmentId: null },
  { id: 2, orgId: "org-1", name: "South", sortOrder: 2, departmentId: null },
];

describe("PrintOptionsModal", () => {
  it("keeps the choices as they stand for the browser's own Print", async () => {
    const user = userEvent.setup();
    const choicesRef: { current: PrintConfig | null } = { current: null };
    const { unmount } = render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks={1}
        viewStart={new Date(2026, 9, 18)}
        choicesRef={choicesRef}
        onPrint={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await user.click(screen.getByText("Black and white"));
    expect(choicesRef.current).toMatchObject({ color: "mono", starts: ["2026-10-18"] });
    unmount();
    expect(choicesRef.current).toBeNull();
  });

  it("selects and clears every area with the All checkbox, which is mixed between", async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks={1}
        viewStart={new Date(2026, 9, 18)}
        onPrint={onPrint}
        onClose={vi.fn()}
      />,
    );
    const all = screen.getByLabelText<HTMLInputElement>(/All Schedule Areas/i);
    expect(all).toBeChecked();

    await user.click(all);
    expect(screen.getByLabelText("North")).not.toBeChecked();
    expect(screen.getByRole("button", { name: /Preview/i })).toHaveAttribute(
      "aria-disabled",
      "true",
    );

    await user.click(screen.getByLabelText("South"));
    expect(all.indeterminate).toBe(true);
    await user.click(screen.getByRole("button", { name: /Preview/i }));
    expect(onPrint).toHaveBeenCalledWith(
      expect.objectContaining({ selectedFocusAreas: ["South"] }),
    );
  });

  it("opens again on the last choices", async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    const config: PrintConfig = {
      fontSize: 15,
      selectedFocusAreas: ["South"],
      spanWeeks: 1,
      starts: ["2026-10-25"],
      paper: "tabloid",
      color: "mono",
    };
    render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks={2}
        viewStart={new Date(2026, 9, 18)}
        initialConfig={config}
        onPrint={onPrint}
        onClose={vi.fn()}
      />,
    );

    expect(
      within(screen.getByRole("group", { name: "Paper" })).getByRole("button", { pressed: true }),
    ).toHaveTextContent("Tabloid");
    await user.click(screen.getByRole("button", { name: /Preview/i }));
    expect(onPrint).toHaveBeenCalledWith(config);
  });

  it("opens on the week holding today", async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks={2}
        viewStart={new Date(2026, 9, 18)}
        todayKey="2026-10-27"
        onPrint={onPrint}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "1 Week" }));
    await user.click(screen.getByRole("button", { name: /Preview/i }));
    expect(onPrint).toHaveBeenCalledWith(
      expect.objectContaining({ spanWeeks: 1, starts: ["2026-10-25"] }),
    );
  });

  it("closes without asking after a print choice changed", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks={1}
        viewStart={new Date(2026, 9, 18)}
        onPrint={vi.fn()}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole("button", { name: "2 Weeks" }));
    expect(screen.getByRole("button", { name: /^close$/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^close$/i }));

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("prints full shift names one week at a time", async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks="month"
        viewStart={new Date(2026, 9, 1)}
        onPrint={onPrint}
        onClose={vi.fn()}
        shiftDisplayMode="name"
      />,
    );

    expect(screen.getByRole("button", { name: "2 Weeks" })).toBeDisabled();
    expect(screen.getByText("Full shift names print one week at a time.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Preview/i }));

    expect(onPrint).toHaveBeenCalledWith(expect.objectContaining({ spanWeeks: 1 }));
  });

  it("offers no month, and prints a month on screen as its first two weeks", async () => {
    const user = userEvent.setup();
    const onPrint = vi.fn();
    render(
      <PrintOptionsModal
        focusAreas={focusAreas}
        currentSpanWeeks="month"
        viewStart={new Date(2026, 9, 1)}
        onPrint={onPrint}
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByRole("button", { name: "Month" })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Preview/i }));

    expect(onPrint).toHaveBeenCalledWith(expect.objectContaining({ spanWeeks: 2 }));
  });
});
