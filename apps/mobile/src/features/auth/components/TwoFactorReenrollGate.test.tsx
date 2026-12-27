import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createReactNativeModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));
const useBootstrap = vi.fn();
const handleExpiredMobileSession = vi.fn();
const invalidateQueries = vi.fn();

vi.mock("../../../shared/providers/AuthSessionProvider", () => ({
  useSessionState: () => ({ accessToken: "token-123", isLoading: false }),
}));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({
    invalidateQueries: (...args: unknown[]) => invalidateQueries(...args),
  }),
}));
vi.mock("../hooks/useBootstrap", () => ({
  useBootstrap: (...args: unknown[]) => useBootstrap(...args),
}));
vi.mock("../../../shared/lib/auth-reset", () => ({
  handleExpiredMobileSession: (...args: unknown[]) => handleExpiredMobileSession(...args),
}));
vi.mock("../../profile/components/TwoFactorSheet", () => ({
  TwoFactorSheet: ({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) =>
    visible ? <button onClick={onDismiss}>close-setup</button> : null,
}));

import { TwoFactorReenrollGate } from "./TwoFactorReenrollGate";

const TITLE = "Your two-factor was reset";

function renderGate() {
  return render(
    <TwoFactorReenrollGate>
      <div>app-content</div>
    </TwoFactorReenrollGate>,
  );
}

describe("TwoFactorReenrollGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateQueries.mockResolvedValue(undefined);
  });

  it("holds the app after a reset, and stands aside for the setup sheet", async () => {
    useBootstrap.mockReturnValue({ data: { mfaReenrollRequired: true } });
    renderGate();

    expect(screen.getByText(TITLE)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Set up two-factor"));
    // One sheet leaves before the other comes.
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(screen.queryByText("close-setup")).not.toBeInTheDocument();
    expect(await screen.findByText("close-setup")).toBeInTheDocument();
  });

  it("asks bootstrap again when setup closes, and stays down meanwhile", async () => {
    let settle: () => void = () => {};
    invalidateQueries.mockReturnValue(new Promise<void>((resolve) => (settle = resolve)));
    useBootstrap.mockReturnValue({ data: { mfaReenrollRequired: true } });
    renderGate();
    fireEvent.click(screen.getByText("Set up two-factor"));
    fireEvent.click(await screen.findByText("close-setup"));

    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ["mobile", "bootstrap"] });
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    settle();
    // Still required: closed without finishing.
    expect(await screen.findByText(TITLE)).toBeInTheDocument();
  });

  it("lets them sign out instead", () => {
    useBootstrap.mockReturnValue({ data: { mfaReenrollRequired: true } });
    renderGate();
    fireEvent.click(screen.getByText("Sign out"));
    expect(handleExpiredMobileSession).toHaveBeenCalled();
  });

  it.each([
    ["no reset is pending", { mfaReenrollRequired: false }],
    ["bootstrap has not answered", undefined],
  ])("stays out of the way when %s", (_name, data) => {
    useBootstrap.mockReturnValue({ data });
    renderGate();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(screen.getByText("app-content")).toBeInTheDocument();
  });

  it("waits for the terms gate first", () => {
    useBootstrap.mockReturnValue({
      data: { mfaReenrollRequired: true, acceptedCurrentTerms: false },
    });
    renderGate();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });
});
