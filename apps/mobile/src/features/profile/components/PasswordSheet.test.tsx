import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResponseError } from "@dubgrid/api-client";
import { createReactNativeModule } from "../../../test/native";

const useAccessToken = vi.fn();
const getSupabaseClient = vi.fn();
const handleExpiredMobileSession = vi.fn();
const disablePushForCurrentDevice = vi.fn();
const pushToast = vi.fn();
const requireMobileCredentialAssurance = vi.fn();
const reauthenticateMobileMfa = vi.fn();
const signOutMobileSessions = vi.fn();
const stepUpRun = vi.fn();

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("../../auth/hooks/useAccessToken", () => ({
  useAccessToken,
}));

vi.mock("../../../shared/lib/api", () => ({
  requireMobileCredentialAssurance: (...args: unknown[]) =>
    requireMobileCredentialAssurance(...args),
  signOutMobileSessions: (...args: unknown[]) => signOutMobileSessions(...args),
}));

vi.mock("../../../shared/lib/env", () => ({
  getMobileEnvConfig: () => ({
    apiBaseUrl: "https://app.dubgrid.com",
  }),
}));

vi.mock("../../../shared/lib/supabase", () => ({
  getSupabaseClient,
}));

const clearSavedStepUpPassword = vi.fn();
vi.mock("../../../shared/lib/biometric-step-up", () => ({
  clearSavedStepUpPassword: (...args: unknown[]) => clearSavedStepUpPassword(...args),
}));

vi.mock("../../../shared/lib/auth-reset", () => ({
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

vi.mock("../../../shared/lib/mfa-lifecycle", () => ({
  reauthenticateMobileMfa: (...args: unknown[]) => reauthenticateMobileMfa(...args),
}));

vi.mock("../hooks/useMobileStepUpAction", () => ({
  useMobileStepUpAction: () => ({ run: stepUpRun, active: false, sheet: null }),
}));

let PasswordSheet: (typeof import("./PasswordSheet"))["PasswordSheet"];
const onDismiss = vi.fn();
const updateUser = vi.fn();

beforeAll(async () => {
  ({ PasswordSheet } = await import("./PasswordSheet"));
});

const refusal = (code: string) => new ApiResponseError("Refused", 403, { error: "Refused", code });
const stepUpRequired = (method: string) =>
  new ApiResponseError("Confirm your identity.", 403, { code: "STEP_UP_REQUIRED", method });

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function press(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

async function reachNewPassword() {
  render(<PasswordSheet mfaEnabled={false} onDismiss={onDismiss} visible />);
  type("Current password", "Old-password-123");
  await press("Continue");
}

async function changePassword() {
  await reachNewPassword();
  type("New password", "New-password-123");
  type("Confirm new password", "New-password-123");
  await press("Update password");
}

describe("PasswordSheet", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    disablePushForCurrentDevice.mockResolvedValue(undefined);
    handleExpiredMobileSession.mockResolvedValue(undefined);
    requireMobileCredentialAssurance.mockResolvedValue({ success: true });
    reauthenticateMobileMfa.mockResolvedValue({
      access_token: "fresh-token",
      refresh_token: "fresh-refresh",
    });
    signOutMobileSessions.mockResolvedValue({ success: true });
    updateUser.mockResolvedValue({ error: null });
    getSupabaseClient.mockReturnValue({ auth: { updateUser } });
    useAccessToken.mockReturnValue("token-123");
    stepUpRun.mockImplementation(async (action) => {
      await action("retry-token");
      return true;
    });
  });

  it("asks for the current password before it shows the new one", async () => {
    render(<PasswordSheet mfaEnabled={false} onDismiss={onDismiss} visible />);
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();

    type("Current password", "Old-password-123");
    await press("Continue");

    expect(reauthenticateMobileMfa).toHaveBeenCalledWith(
      "token-123",
      "Old-password-123",
      undefined,
    );
    expect(screen.getByLabelText("New password")).toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
  });

  it("changes the password on the new session and signs out every one", async () => {
    await changePassword();

    expect(requireMobileCredentialAssurance).toHaveBeenCalledWith("fresh-token");
    expect(updateUser).toHaveBeenCalledWith({
      password: "New-password-123",
      current_password: "Old-password-123",
    });
    // Pushes off before the token dies, not after.
    expect(disablePushForCurrentDevice.mock.invocationCallOrder[0]).toBeLessThan(
      signOutMobileSessions.mock.invocationCallOrder[0],
    );
    expect(signOutMobileSessions).toHaveBeenCalledWith("fresh-token", {
      scope: "global",
      reason: "password_change",
    });
    expect(handleExpiredMobileSession).toHaveBeenCalledWith();
  });

  it.each([
    ["a server that names it", refusal("WRONG_PASSWORD")],
    ["an older server", new ApiResponseError("Refused", 403, { error: "Refused" })],
  ])("says the password is wrong, from %s", async (_name, failure) => {
    reauthenticateMobileMfa.mockRejectedValue(failure);
    await reachNewPassword();

    expect(screen.getByText("Wrong password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveValue("Old-password-123");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("asks a two-factor account for its code and sends both together (F-62)", async () => {
    render(<PasswordSheet mfaEnabled onDismiss={onDismiss} visible />);
    type("Current password", "Old-password-123");
    await press("Continue");
    expect(reauthenticateMobileMfa).not.toHaveBeenCalled();

    type("Authenticator code", "123456");
    await press("Continue");

    expect(reauthenticateMobileMfa).toHaveBeenCalledWith("token-123", "Old-password-123", "123456");
    expect(screen.getByLabelText("New password")).toBeInTheDocument();
  });

  it("goes back to the password when that was the wrong one of the two", async () => {
    reauthenticateMobileMfa.mockRejectedValue(refusal("WRONG_PASSWORD"));
    render(<PasswordSheet mfaEnabled onDismiss={onDismiss} visible />);
    type("Current password", "Old-password-123");
    await press("Continue");
    type("Authenticator code", "123456");
    await press("Continue");

    expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    expect(screen.getByText("Wrong password.")).toBeInTheDocument();
  });

  it("stays on the code when the code was wrong, with a Back to the password", async () => {
    reauthenticateMobileMfa.mockRejectedValue(refusal("WRONG_CODE"));
    render(<PasswordSheet mfaEnabled onDismiss={onDismiss} visible />);
    type("Current password", "Old-password-123");
    await press("Continue");
    type("Authenticator code", "123456");
    await press("Continue");

    expect(screen.getByLabelText("Authenticator code")).toHaveValue("");
    expect(screen.getByText("Wrong code. Enter a new one.")).toBeInTheDocument();

    await press("Back");
    expect(screen.getByLabelText("Current password")).toHaveValue("Old-password-123");
  });

  it("asks for the code when only the server knows two-factor is on (F-62)", async () => {
    reauthenticateMobileMfa.mockRejectedValue(stepUpRequired("totp"));
    await reachNewPassword();
    expect(screen.getByLabelText("Authenticator code")).toBeInTheDocument();
  });

  it("asks for the current password again when it was confirmed too long ago", async () => {
    requireMobileCredentialAssurance.mockRejectedValue(stepUpRequired("password"));
    await changePassword();

    expect(updateUser).not.toHaveBeenCalled();
    expect(
      screen.getByText("It's been a while. Enter your current password again."),
    ).toBeInTheDocument();
    type("Current password", "Old-password-123");
    await press("Continue");
    expect(screen.getByLabelText("New password")).toHaveValue("New-password-123");
  });

  it("lists every rule and keeps the button off until they match", async () => {
    await reachNewPassword();
    for (const rule of [
      "At least 10 characters",
      "Lowercase letter",
      "Uppercase letter",
      "Number",
      "Symbol",
    ]) {
      expect(screen.getByText(rule)).toBeInTheDocument();
    }
    type("New password", "New-password-123");
    type("Confirm new password", "New-password-12");
    expect(screen.getByText("Passwords don't match.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update password" })).toBeDisabled();
  });

  it("shows both new fields with one eye", async () => {
    await reachNewPassword();
    fireEvent.click(screen.getByRole("button", { name: "Show new password" }));
    expect(screen.getByLabelText("New password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Confirm new password")).toHaveAttribute("type", "text");
  });

  // A lost response may hide an applied change; treating it as a failure used
  // to leave every old session signed in (41b2).
  it.each([
    ["a lost response", new TypeError("Network request failed")],
    ["a deadline", Object.assign(new Error("Request timed out"), { name: "RequestTimeoutError" })],
  ])("signs out everywhere after %s", async (_name, failure) => {
    updateUser.mockRejectedValue(failure);
    await changePassword();

    await waitFor(() => expect(handleExpiredMobileSession).toHaveBeenCalled());
    expect(signOutMobileSessions).toHaveBeenCalledTimes(1);
    expect(pushToast).toHaveBeenCalledWith({
      message:
        "Couldn't confirm the change, so you're signed out everywhere. Try your new password, then your old one.",
      tone: "info",
    });
  });

  it("signs nothing out when the update is definitely refused", async () => {
    updateUser.mockResolvedValue({
      error: Object.assign(new Error("New password should be different"), {
        status: 422,
        code: "same_password",
      }),
    });
    await changePassword();

    expect(signOutMobileSessions).not.toHaveBeenCalled();
    expect(handleExpiredMobileSession).not.toHaveBeenCalled();
    expect(screen.getByLabelText("New password")).toHaveValue("New-password-123");
  });

  // The retry used to run the update again with the same password, which the
  // provider refuses as unchanged, so the sign-out could never finish (F-02).
  it("finishes only the sign-out once the password has changed", async () => {
    signOutMobileSessions.mockRejectedValueOnce(new TypeError("Network request failed"));
    await changePassword();

    // A later identity check must not be offered the old password.
    expect(clearSavedStepUpPassword).toHaveBeenCalled();
    expect(
      screen.getByText("Your password changed, but we couldn't sign out every device."),
    ).toBeInTheDocument();

    await press("Sign out everywhere");
    expect(handleExpiredMobileSession).toHaveBeenCalled();
    expect(updateUser).toHaveBeenCalledTimes(1);
    expect(signOutMobileSessions).toHaveBeenLastCalledWith("retry-token", {
      scope: "global",
      reason: "password_change",
    });
  });

  // Once the change landed, "stays as it was" is false and leaving strands
  // the sign-out (F-09).
  it("warns that the sign-out is unfinished when closing after the change", async () => {
    signOutMobileSessions.mockRejectedValueOnce(new Error("revocation unavailable"));
    await changePassword();
    await press("Close");
    expect(screen.getByText("Leave without signing out?")).toBeInTheDocument();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("closes at once with nothing typed, and asks over a new password", async () => {
    await reachNewPassword();
    type("New password", "part-entered");
    await press("Close");
    expect(screen.getByText("Discard this password change?")).toBeInTheDocument();
    await press("Keep editing");
    expect(screen.getByLabelText("New password")).toHaveValue("part-entered");
    type("New password", "");
    await press("Close");
    expect(onDismiss).toHaveBeenCalled();
  });
});
