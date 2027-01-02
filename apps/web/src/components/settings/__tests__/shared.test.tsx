import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { swatchMark } from "@/components/settings/PresetSwatches";
import { PresetColorPicker } from "@/components/settings/shared";

describe("PresetColorPicker", () => {
  it("renders its palette in a portal so it can escape clipped cards", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div style={{ overflow: "hidden", width: 180, padding: 12 }}>
        <PresetColorPicker valueBg="#EFF4FF" onChange={vi.fn()} />
      </div>,
    );

    await user.click(screen.getByRole("button", { name: /color preset:/i }));

    const dialog = await screen.findByRole("dialog", {
      name: "Choose color preset",
    });

    expect(container).not.toContainElement(dialog);
  });

  it("applies the selected preset and closes the palette", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<PresetColorPicker valueBg="#EFF4FF" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: /color preset:/i }));
    await user.click(screen.getByRole("radio", { name: "Lilac" }));

    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "lilac",
        name: "Lilac",
        bg: "#F3E2FF",
      }),
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Choose color preset" })).not.toBeInTheDocument();
    });
  });

  it("names its trigger once, by the hint rather than a native tooltip", () => {
    render(<PresetColorPicker valueBg="#EFF4FF" onChange={vi.fn()} />);

    const trigger = screen.getByRole("button", { name: "Color preset: Powder" });
    expect(trigger).not.toHaveAttribute("title");
    expect(trigger).toHaveStyle({ borderRadius: "9999px" });
  });

  it("marks the colors already in use", async () => {
    const user = userEvent.setup();
    render(
      <PresetColorPicker
        valueBg="#EFF4FF"
        uses={[{ bg: "#9BEDF3", name: "Day Shift", code: "D" }]}
        onChange={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /color preset:/i }));

    const cyan = await screen.findByRole("radio", { name: "Cyan, used by Day Shift" });
    expect(cyan.closest("label")).toHaveTextContent("D");
  });

  it("stays open while the arrow keys move through the colors, until Enter", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PresetColorPicker valueBg="#EFF4FF" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: /color preset:/i }));
    (await screen.findByRole("radio", { name: "Powder" })).focus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Choose color preset" })).toBeInTheDocument();

    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Choose color preset" })).not.toBeInTheDocument();
    });
  });
});

describe("swatchMark", () => {
  const use = (code: string | null) => ({ bg: "#9BEDF3", name: "Day Shift", code });

  it("shows a code, how many more, or a dot when there is no code that fits", () => {
    expect(swatchMark([])).toBeNull();
    expect(swatchMark([use("d")])).toBe("D");
    expect(swatchMark([use("D"), use("D")])).toBe("D");
    expect(swatchMark([use("D"), use("OFC"), use("VN")])).toBe("D +2");
    expect(swatchMark([use(null)])).toBe("•");
    expect(swatchMark([use("TRAINING")])).toBe("•");
  });
});
