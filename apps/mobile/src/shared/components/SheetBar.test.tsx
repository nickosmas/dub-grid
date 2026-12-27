import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../test/native";
import { SheetBar } from "./SheetBar";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

const close = { label: "Close", disabled: false, onClose: vi.fn() };

describe("SheetBar", () => {
  it("puts Back at the left, the title between, and the X at the right", () => {
    const onBack = vi.fn();
    render(<SheetBar close={close} onBack={onBack} title="New password" />);

    const back = screen.getByRole("button", { name: "Back" });
    const title = screen.getByText("New password");
    const x = screen.getByRole("button", { name: "Close" });
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(back.compareDocumentPosition(title) & follows).toBeTruthy();
    expect(title.compareDocumentPosition(x) & follows).toBeTruthy();

    fireEvent.click(back);
    fireEvent.click(x);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(close.onClose).toHaveBeenCalledTimes(1);
  });

  it("has no buttons on a sheet that must be answered", () => {
    render(<SheetBar close={null} title="Your privacy" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the X in place, turned off, while the sheet is busy", () => {
    render(<SheetBar close={{ ...close, disabled: true }} title="Permissions" />);
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
  });
});
