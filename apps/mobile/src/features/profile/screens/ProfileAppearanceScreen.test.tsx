import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule, createScreenModule } from "../../../test/native";

vi.mock("../../../shared/navigation/PageBarTitle", () => ({ PageBarTitle: () => null }));
vi.mock("../../../shared/layout/useReturnToSplit", () => ({ useReturnToSplit: () => undefined }));
vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("../../../shared/components/Screen", async () => createScreenModule(await import("react")));

const useThemeMode = vi.fn();

vi.mock("../../../shared/providers/ThemeModeProvider", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../shared/providers/ThemeModeProvider")>();
  return {
    ...actual,
    useThemeMode: () => useThemeMode(),
  };
});

import { getThemePreferenceLabel } from "../lib/appearance-options";
import ProfileAppearanceScreen from "./ProfileAppearanceScreen";

describe("ProfileAppearanceScreen", () => {
  const setPreference = vi.fn();

  beforeEach(() => {
    setPreference.mockReset();
    useThemeMode.mockReturnValue({ preference: "system", setPreference });
  });

  it("renders all three appearance options", () => {
    render(<ProfileAppearanceScreen />);

    expect(screen.getByText("Appearance")).toBeInTheDocument();
    expect(screen.getByText("Light")).toBeInTheDocument();
    expect(screen.getByText("Dark")).toBeInTheDocument();
    expect(screen.getByText("System")).toBeInTheDocument();
  });

  it("marks the current preference as selected", () => {
    useThemeMode.mockReturnValue({ preference: "dark", setPreference });

    render(<ProfileAppearanceScreen />);

    expect(screen.getByLabelText("Dark")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Light")).toHaveAttribute("aria-checked", "false");
  });

  it("applies the chosen preference at once", () => {
    render(<ProfileAppearanceScreen />);

    fireEvent.click(screen.getByLabelText("Light"));

    expect(setPreference).toHaveBeenCalledWith("light");
  });

  it("labels the row that opens it with the current preference", () => {
    expect(getThemePreferenceLabel("system")).toBe("System");
    expect(getThemePreferenceLabel("dark")).toBe("Dark");
  });
});
