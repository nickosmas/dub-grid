import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BrandSymbol } from "./BrandMark";

vi.mock("../providers/ThemeModeProvider", () => ({
  useIsDarkMode: () => false,
  useMobileColors: () => ({ textPrimary: "#0F172A" }),
}));

describe("BrandSymbol", () => {
  // iOS grays every tinted image while a sheet is up, so the logo behind the
  // privacy sheet lost its blue.
  it("draws its cards as shapes, never as images a sheet can gray", () => {
    const { container } = render(<BrandSymbol height={30} />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.querySelectorAll("svg-svg > svg-path")).toHaveLength(3);
  });
});
