import React from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { User } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { SecurityPanel } from "@/components/account/SecurityPanel";
import { queryKeys } from "@/lib/query-keys";

const mockSignOut = vi.fn();
const signOutAccountSessions = vi.fn();
const requireCredentialAssurance = vi.fn();
const updateBrowserUserPassword = vi.fn();
const reauthenticateBrowserMfa = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/profile",
  useSearchParams: () => new URLSearchParams("section=security"),
}));
const stepUpMocks = vi.hoisted(() => ({ context: vi.fn(), confirm: vi.fn() }));
vi.mock("@/features/account/client/step-up", async (load) => ({
  ...(await load<typeof import("@/features/account/client/step-up")>()),
  readStepUpContext: stepUpMocks.context,
  confirmBrowserStepUp: stepUpMocks.confirm,
}));
vi.mock("@/features/account/client/auth", () => ({}));

vi.mock("@dubgrid/domain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dubgrid/domain")>()),
  getPasswordMismatchError: (password: string, confirmation: string) =>
    confirmation.length > 0 && password !== confirmation ? "Passwords do not match." : null,
  isPasswordAcceptable: (password: string) => password.length >= 10,
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/components/settings/shared", () => ({
  SectionCard: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
}));

vi.mock("@/components/Form", () => ({
  Form: ({ children, ...props }: React.FormHTMLAttributes<HTMLFormElement>) => (
    <form {...props}>{children}</form>
  ),
}));

vi.mock("@/components/auth/PasswordInput", () => ({
  PasswordInput: ({
    placeholder,
    value,
    onChange,
  }: {
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
  }) => (
    <input
      aria-label={placeholder}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

vi.mock("@/components/auth/PasswordStrength", () => ({
  PasswordStrength: () => null,
}));

vi.mock("@/components/profile/MFASetup", () => ({
  MFASetup: ({ onStatusChange }: { onStatusChange: (enabled: boolean) => void }) => (
    <>
      <button onClick={() => onStatusChange(true)}>Confirm MFA enabled</button>
      <button onClick={() => onStatusChange(false)}>Confirm MFA disabled</button>
    </>
  ),
}));

vi.mock("@/components/profile/SessionList", () => ({
  SessionList: ({
    onOtherSessionCountChange,
  }: {
    onOtherSessionCountChange?: (count: number) => void;
  }) => (
    <button type="button" onClick={() => onOtherSessionCountChange?.(0)}>
      Report no other sessions
    </button>
  ),
}));

vi.mock("@/components/ui/editor-action-labels", () => ({
  getEditorDismissLabel: () => "Cancel",
}));

vi.mock("@/lib/error-handling", () => ({
  extractErrorMessage: () => "",
}));

vi.mock("@/hooks", () => ({
  useIsInSandbox: () => false,
  useLogout: () => ({ signOut: mockSignOut }),
  usePermissions: () => {
    const { data } = useQuery({
      queryKey: queryKeys.account.permissions("user-1", "org-1"),
      queryFn: async () => ({}),
      staleTime: Infinity,
    });
    return { ...data, isSuperAdmin: true, orgId: "org-1" };
  },
}));

vi.mock("@/features/account/client", () => ({
  reauthenticateBrowserMfa: (...args: unknown[]) => reauthenticateBrowserMfa(...args),
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
  updateBrowserUserPassword: (...args: unknown[]) => updateBrowserUserPassword(...args),
  signOutAccountSessions: (...args: unknown[]) => signOutAccountSessions(...args),
}));

function renderSecurityPanel(queryClient = new QueryClient(), mfaEnabled = false) {
  return render(
    <QueryClientProvider client={queryClient}>
      <SecurityPanel
        user={{ id: "user-1", email: "alex@example.com" } as User}
        profile={mfaEnabled ? ({ mfa_enabled: true } as never) : null}
        setProfile={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

describe("SecurityPanel session actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    signOutAccountSessions.mockReset().mockResolvedValue({ success: true });
    requireCredentialAssurance.mockReset().mockResolvedValue({ success: true });
    updateBrowserUserPassword.mockReset().mockResolvedValue(undefined);
    reauthenticateBrowserMfa
      .mockReset()
      .mockResolvedValue({ access_token: "fresh-token", refresh_token: "fresh-refresh" });
    stepUpMocks.context.mockResolvedValue({ key: "account-org", accessToken: "old-token" });
    stepUpMocks.confirm.mockReset().mockResolvedValue("fresh-token");
  });

  function fillPasswordForm() {
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    fireEvent.change(screen.getByLabelText("Enter your current password"), {
      target: { value: "OldPass1!xyz" },
    });
    fireEvent.change(screen.getByLabelText("Enter new password"), {
      target: { value: "StrongPass1!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "StrongPass1!" },
    });
  }

  function confirmUpdate() {
    fireEvent.click(screen.getByRole("button", { name: "Update Password" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "Update password?" })).getByRole("button", {
        name: "Update and sign out",
      }),
    );
  }

  // Every change runs on a brand-new session, which Supabase's secure
  // password change always accepts (F-62).
  it("signs in again with the current password, then changes it once on the new session", async () => {
    const steps: string[] = [];
    reauthenticateBrowserMfa.mockImplementation(async () => {
      steps.push("re-sign-in");
      return { access_token: "fresh-token", refresh_token: "fresh-refresh" };
    });
    requireCredentialAssurance.mockImplementation(async (token: string) => {
      steps.push(`assurance ${token}`);
      return { success: true };
    });
    updateBrowserUserPassword.mockImplementation(async () => {
      steps.push("update");
    });
    renderSecurityPanel();
    expect(screen.queryByLabelText("Authenticator Code")).toBeNull();
    fillPasswordForm();
    confirmUpdate();

    await waitFor(() => expect(updateBrowserUserPassword).toHaveBeenCalledOnce());
    expect(reauthenticateBrowserMfa).toHaveBeenCalledWith("OldPass1!xyz", undefined);
    expect(steps).toEqual(["re-sign-in", "assurance fresh-token", "update"]);
    expect(updateBrowserUserPassword).toHaveBeenCalledWith("StrongPass1!", "OldPass1!xyz");
    expect(mockSignOut).toHaveBeenCalledWith({ scope: "global", reason: "password-changed" });
  });

  it("asks a two-factor account for its code and signs in again with both", async () => {
    renderSecurityPanel(new QueryClient(), true);
    fillPasswordForm();
    expect(screen.getByRole("button", { name: "Update Password" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Authenticator Code"), {
      target: { value: "123456" },
    });
    confirmUpdate();

    await waitFor(() => expect(updateBrowserUserPassword).toHaveBeenCalledOnce());
    expect(reauthenticateBrowserMfa).toHaveBeenCalledWith("OldPass1!xyz", "123456");
  });

  it("shows the code field when the server says the account has two-factor", async () => {
    reauthenticateBrowserMfa.mockRejectedValueOnce(
      Object.assign(new Error("Confirm"), {
        status: 403,
        code: "STEP_UP_REQUIRED",
        method: "totp",
      }),
    );
    renderSecurityPanel();
    fillPasswordForm();
    confirmUpdate();

    expect(await screen.findByLabelText("Authenticator Code")).toBeInTheDocument();
    expect(
      screen.getByText("Enter the code from your authenticator app to continue."),
    ).toBeInTheDocument();
    expect(updateBrowserUserPassword).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("needs the current password before a change can be submitted", () => {
    renderSecurityPanel();
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));
    fireEvent.change(screen.getByLabelText("Enter new password"), {
      target: { value: "StrongPass1!" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "StrongPass1!" },
    });
    expect(screen.getByRole("button", { name: "Update Password" })).toBeDisabled();
  });

  async function confirmPasswordChange() {
    renderSecurityPanel();
    fillPasswordForm();
    confirmUpdate();
    await waitFor(() => expect(updateBrowserUserPassword).toHaveBeenCalledOnce());
  }

  // A lost response may hide an applied change: finishing it as one signs
  // everything out, where "couldn't update" left every old session live (41b2).
  it("signs out everywhere when the update's outcome is unknown", async () => {
    updateBrowserUserPassword.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await confirmPasswordChange();

    await waitFor(() =>
      expect(mockSignOut).toHaveBeenCalledWith({
        scope: "global",
        reason: "password-unconfirmed",
      }),
    );
  });

  it("treats a deadline like a lost response", async () => {
    updateBrowserUserPassword.mockRejectedValueOnce(
      Object.assign(new Error("Request timed out"), { name: "RequestTimeoutError" }),
    );
    await confirmPasswordChange();

    await waitFor(() =>
      expect(mockSignOut).toHaveBeenCalledWith({
        scope: "global",
        reason: "password-unconfirmed",
      }),
    );
  });

  it("keeps the form and signs nothing out when the update is definitely refused", async () => {
    updateBrowserUserPassword.mockRejectedValueOnce(
      Object.assign(new Error("New password should be different from the old password."), {
        status: 422,
        code: "same_password",
      }),
    );
    await confirmPasswordChange();

    // This file stubs the message extractor, so the refusal lands on the
    // generic copy; what matters is that nothing was signed out.
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("We couldn't update your password. Try again."),
    );
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Enter new password")).toBeInTheDocument();
  });

  it("keeps the drafts and changes nothing when the current password is refused", async () => {
    reauthenticateBrowserMfa.mockRejectedValueOnce(new Error("We couldn't confirm your password."));
    renderSecurityPanel();
    fillPasswordForm();
    confirmUpdate();

    await waitFor(() => expect(reauthenticateBrowserMfa).toHaveBeenCalledOnce());
    expect(screen.getByLabelText("Enter new password")).toHaveValue("StrongPass1!");
    expect(screen.getByLabelText("Confirm new password")).toHaveValue("StrongPass1!");
    expect(updateBrowserUserPassword).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it.each(["enabled", "disabled"])(
    "refreshes only this account's shared status after MFA is confirmed %s",
    async (status) => {
      const client = new QueryClient();
      const ownPermissions = queryKeys.account.permissions("user-1", "org-1");
      const otherOrg = queryKeys.account.permissions("user-1", "org-2");
      const otherUser = queryKeys.account.permissions("user-2", "org-1");
      for (const key of [ownPermissions, otherOrg, otherUser]) client.setQueryData(key, {});
      renderSecurityPanel(client);
      expect(client.getQueryState(ownPermissions)?.isInvalidated).toBe(false);

      fireEvent.click(screen.getByRole("button", { name: `Confirm MFA ${status}` }));

      await waitFor(() => expect(client.getQueryState(ownPermissions)?.isInvalidated).toBe(true));
      expect(client.getQueryState(otherOrg)?.isInvalidated).toBe(true);
      expect(client.getQueryState(otherUser)?.isInvalidated).toBe(false);
    },
  );

  it("confirms before signing out other devices", () => {
    renderSecurityPanel();

    fireEvent.click(screen.getByRole("button", { name: "Sign out other devices" }));

    expect(signOutAccountSessions).not.toHaveBeenCalled();
    expect(
      screen.getByRole("alertdialog", { name: "Sign out other devices?" }),
    ).toBeInTheDocument();
  });

  it("disables the other-devices action when there are no other active sessions", () => {
    renderSecurityPanel();

    fireEvent.click(screen.getByRole("button", { name: "Report no other sessions" }));

    // The hint saying why keeps it reachable, so it is aria-disabled rather than disabled.
    expect(screen.getByRole("button", { name: "Sign out other devices" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("signs out other devices only after confirmation", async () => {
    renderSecurityPanel();
    fireEvent.click(screen.getByRole("button", { name: "Sign out other devices" }));

    const dialog = screen.getByRole("alertdialog", { name: "Sign out other devices?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));

    await waitFor(() =>
      expect(signOutAccountSessions).toHaveBeenCalledExactlyOnceWith("others", "old-token"),
    );
  });

  it("confirms before signing out everywhere", () => {
    renderSecurityPanel();

    fireEvent.click(screen.getByRole("button", { name: "Sign out all devices" }));

    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Sign out all devices?" })).toBeInTheDocument();
  });

  it("signs out everywhere before starting local browser teardown", async () => {
    renderSecurityPanel();
    fireEvent.click(screen.getByRole("button", { name: "Sign out all devices" }));

    const dialog = screen.getByRole("alertdialog", { name: "Sign out all devices?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" }));
    expect(signOutAccountSessions).toHaveBeenCalledExactlyOnceWith("global", "old-token");
  });

  it.each(["others", "global"] as const)(
    "reuses fresh proof for %s without stacking dialogs",
    async (scope) => {
      signOutAccountSessions.mockRejectedValueOnce(
        Object.assign(new Error("Confirm"), {
          status: 403,
          code: "STEP_UP_REQUIRED",
          method: "totp",
        }),
      );
      renderSecurityPanel();
      const name = scope === "others" ? "Sign out other devices" : "Sign out all devices";
      fireEvent.click(screen.getByRole("button", { name }));
      fireEvent.click(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sign out" }),
      );
      const challenge = await screen.findByRole("dialog", { name: "Confirm your identity" });
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      expect(mockSignOut).not.toHaveBeenCalled();
      fireEvent.change(within(challenge).getByLabelText("Authenticator code"), {
        target: { value: "123456" },
      });
      fireEvent.click(within(challenge).getByRole("button", { name: "Continue" }));
      await waitFor(() =>
        expect(signOutAccountSessions).toHaveBeenLastCalledWith(scope, "fresh-token"),
      );
      expect(signOutAccountSessions).toHaveBeenCalledTimes(2);
      if (scope === "global")
        await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" }));
      else expect(mockSignOut).not.toHaveBeenCalled();
    },
  );

  it("restores the original confirmation when fresh proof is cancelled", async () => {
    signOutAccountSessions.mockRejectedValueOnce(
      Object.assign(new Error("Confirm"), {
        status: 403,
        code: "STEP_UP_REQUIRED",
        method: "totp",
      }),
    );
    renderSecurityPanel();
    fireEvent.click(screen.getByRole("button", { name: "Sign out all devices" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sign out" }),
    );
    const challenge = await screen.findByRole("dialog", { name: "Confirm your identity" });
    fireEvent.click(within(challenge).getByRole("button", { name: "Cancel" }));
    await screen.findByRole("alertdialog", { name: "Sign out all devices?" });
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(signOutAccountSessions).toHaveBeenCalledOnce();
  });

  it("does not automatically retry or navigate after an ambiguous bulk failure", async () => {
    signOutAccountSessions.mockRejectedValueOnce(new TypeError("network failure"));
    renderSecurityPanel();
    fireEvent.click(screen.getByRole("button", { name: "Sign out all devices" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sign out" }),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole("alertdialog")).getByRole("button", { name: "Sign out" }),
      ).toBeEnabled(),
    );
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(signOutAccountSessions).toHaveBeenCalledOnce();
  });
});
