import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiResponseError } from "@dubgrid/api-client";
import { createReactNativeModule, createSafeAreaContextModule } from "../../../test/native";

vi.mock("react-native", async () => createReactNativeModule(await import("react")));

vi.mock("react-native-safe-area-context", async () =>
  createSafeAreaContextModule(await import("react")),
);

const routerPush = vi.fn();
const routerReplace = vi.fn();
const searchParams: { next?: string } = {};
const useSessionState = vi.fn();
const getSupabaseClient = vi.fn();
const loginToOrganization = vi.fn();
const lookupOrganization = vi.fn();
const registerMobileSessionPresence = vi.fn();
const verifyMobileTotpFactor = vi.fn();
const recordMobileSignInCompleted = vi.fn();
const loadLastOrg = vi.fn();
const saveLastOrg = vi.fn();
const loadRememberedOrgs = vi.fn();
const forgetRememberedOrg = vi.fn();
const requestDomainReminder = vi.fn();
const pushToast = vi.fn();
const getBootstrap = vi.fn();

vi.mock("expo-router", async () => {
  const React = await import("react");

  return {
    Redirect: ({ href }: { href: string }) => React.createElement("div", {}, `redirect:${href}`),
    router: {
      push: routerPush,
      replace: routerReplace,
    },
    useLocalSearchParams: () => searchParams,
  };
});

vi.mock("../../../shared/providers/AuthSessionProvider", () => ({
  useSessionState,
}));

vi.mock("../../../shared/providers/ToastProvider", () => ({
  useToast: () => ({
    pushToast,
  }),
}));

vi.mock("../../../shared/lib/supabase", () => ({
  getSupabaseClient,
}));

vi.mock("../../../shared/lib/api", () => ({
  getBootstrap,
  loginToOrganization,
  lookupOrganization,
  recordMobileSignInCompleted,
  registerMobileSessionPresence,
  requestDomainReminder,
  verifyMobileTotpFactor,
}));

// The fake bootstraps here are partial; prefetch-home has its own tests.
vi.mock("../lib/prefetch-home", () => ({ prefetchHomeQueries: vi.fn() }));
const decideNotificationsStep = vi.fn(async (_userId: string) => false);
vi.mock("../../notifications/lib/notifications-step-decision", () => ({
  decideNotificationsStep: (userId: string) => decideNotificationsStep(userId),
}));

const rememberSignInPassword = vi.fn();
vi.mock("../../../shared/lib/biometric-step-up", () => ({
  rememberSignInPassword: (...args: unknown[]) => rememberSignInPassword(...args),
  clearSavedStepUpPassword: vi.fn(async () => undefined),
}));

vi.mock("../../../shared/lib/session", () => ({
  forgetRememberedOrg,
  loadLastOrg,
  loadRememberedOrgs,
  saveLastOrg,
}));

let isConsentDecisionPending = false;
const recheckConsentDecision = vi.fn();

vi.mock("../../consent/components/ConsentGate", () => ({
  useIsConsentDecisionPending: () => isConsentDecisionPending,
  useRecheckConsentDecision: () => recheckConsentDecision,
}));

let LoginScreen: (typeof import("./LoginScreen"))["default"];
let queryClient: (typeof import("../../../shared/lib/query-client"))["queryClient"];
let buildBootstrapQueryKey: (typeof import("../hooks/useBootstrap"))["buildBootstrapQueryKey"];
let isSignInHandoffPending: (typeof import("../lib/sign-in-handoff"))["isSignInHandoffPending"];

beforeAll(async () => {
  LoginScreen = (await import("./LoginScreen")).default;
  queryClient = (await import("../../../shared/lib/query-client")).queryClient;
  buildBootstrapQueryKey = (await import("../hooks/useBootstrap")).buildBootstrapQueryKey;
  isSignInHandoffPending = (await import("../lib/sign-in-handoff")).isSignInHandoffPending;
});

// The organization step shows once the remembered-organization check settles.
async function renderLogin() {
  const view = render(<LoginScreen />);
  await screen.findByPlaceholderText("yourorg");
  return view;
}

describe("LoginScreen", () => {
  beforeEach(() => {
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://example-project.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "anon-key");
    vi.stubEnv("EXPO_PUBLIC_API_BASE_URL", "https://dubgrid.com");

    routerReplace.mockReset();
    rememberSignInPassword.mockReset();
    useSessionState.mockReset();
    getSupabaseClient.mockReset();
    loginToOrganization.mockReset();
    lookupOrganization.mockReset();
    registerMobileSessionPresence.mockReset();
    verifyMobileTotpFactor.mockReset();
    recordMobileSignInCompleted.mockReset().mockResolvedValue(undefined);
    loadLastOrg.mockReset();
    saveLastOrg.mockReset();
    pushToast.mockReset();
    getBootstrap.mockReset();
    getBootstrap.mockResolvedValue({ currentOrg: { id: "org-1" } });
    // The bootstrap prefetch key comes from the token claims, which every fake
    // token here shares, so a warmed cache would hide the next sign-in's fetch.
    queryClient.clear();

    useSessionState.mockReturnValue({
      session: null,
      accessToken: null,
      isLoading: false,
    });
    loadLastOrg.mockResolvedValue(null);
    loadRememberedOrgs.mockReset().mockResolvedValue([]);
    forgetRememberedOrg.mockReset();
    requestDomainReminder.mockReset();
    registerMobileSessionPresence.mockResolvedValue({ success: true });
    isConsentDecisionPending = false;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("places the organization help link below the primary action", async () => {
    await renderLogin();

    const primaryAction = screen.getByRole("button", { name: "Continue" });
    const helpLink = screen.getByRole("button", { name: "Need help with your domain?" });

    expect(primaryAction.compareDocumentPosition(helpLink)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  // The app reads as its own thing: the field has no web suffix, and the web
  // address comes up only as the way to find the domain.
  it("explains the domain through the web address only when asked", async () => {
    await renderLogin();

    expect(screen.getByText("Enter your organization's domain.")).toBeInTheDocument();
    // The field names itself through its placeholder and VoiceOver label; no
    // title sits above it.
    expect(screen.queryByText("Domain")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Domain")).toBeInTheDocument();
    expect(screen.queryByText(/dubgrid\.com/)).not.toBeInTheDocument();
    expect(screen.queryByText("Your invite email")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Need help with your domain?" }));
    // The help opens in its own sheet, never in the page.
    expect(await screen.findByText("Find your domain")).toBeInTheDocument();
    expect(
      screen.getByLabelText(
        "Your domain is the first part of your organization's address, as in yourorg.dubgrid.com.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Your invite email")).toBeInTheDocument();
    expect(screen.getByText("Your browser")).toBeInTheDocument();
    expect(screen.getByText("Your manager or a coworker")).toBeInTheDocument();
    expect(
      screen.getByText("Ask anyone you work with. You all use the same domain."),
    ).toBeInTheDocument();
  });

  it("emails the domain, saying the same thing for every address", async () => {
    requestDomainReminder.mockResolvedValue({ success: true });
    await renderLogin();

    fireEvent.click(screen.getByRole("button", { name: "Need help with your domain?" }));
    fireEvent.click(screen.getByRole("button", { name: "Email me my domain" }));
    expect(await screen.findByText("Get it by email")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Email me" }));
    expect(screen.getByText("Enter your email.")).toBeInTheDocument();
    // A button takes no second press until its first one settles.
    await act(async () => {});

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "nico@example" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me" }));
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(requestDomainReminder).not.toHaveBeenCalled();
    await act(async () => {});

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " nico@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Email me" }));

    expect(await screen.findByText("Check your email")).toBeInTheDocument();
    expect(requestDomainReminder).toHaveBeenCalledWith("nico@example.com");
    expect(screen.getByText(/has an account, we've sent it/)).toHaveTextContent(
      "If nico@example.com has an account",
    );
  });

  it("opens on the organizations this phone has signed in to, once there are two", async () => {
    loadLastOrg.mockResolvedValue({ slug: "maplegrove", name: "Maple Grove", signedIn: true });
    loadRememberedOrgs.mockResolvedValue([
      { slug: "maplegrove", name: "Maple Grove" },
      { slug: "calmhaven", name: "Calm Haven" },
    ]);
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-2", name: "Calm Haven", slug: "calmhaven" },
    });
    render(<LoginScreen />);

    expect(await screen.findByText("Choose your organization.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("yourorg")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Show all/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Calm Haven, calmhaven" }));

    expect(await screen.findByText("Welcome back!")).toBeInTheDocument();
    expect(lookupOrganization).toHaveBeenCalledWith("calmhaven");

    fireEvent.click(screen.getByRole("button", { name: "Switch organization" }));
    expect(await screen.findByText("Choose your organization.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Use another organization" }));
    expect(await screen.findByPlaceholderText("yourorg")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to your organizations" }));
    expect(await screen.findByText("Choose your organization.")).toBeInTheDocument();
  });

  it("forgets an organization on touch and hold, and opens the field once none are left", async () => {
    loadRememberedOrgs.mockResolvedValue([
      { slug: "maplegrove", name: "Maple Grove" },
      { slug: "calmhaven", name: "Calm Haven" },
    ]);
    forgetRememberedOrg
      .mockResolvedValueOnce([{ slug: "calmhaven", name: "Calm Haven" }])
      .mockResolvedValueOnce([]);
    render(<LoginScreen />);
    await screen.findByText("Choose your organization.");

    fireEvent.contextMenu(screen.getByRole("button", { name: "Maple Grove, maplegrove" }));
    expect(await screen.findByText("Forget Maple Grove?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    await waitFor(() => expect(screen.queryByText("Maple Grove")).not.toBeInTheDocument());
    expect(forgetRememberedOrg).toHaveBeenCalledWith("maplegrove");
    expect(screen.getByText("Continue to your organization.")).toBeInTheDocument();

    fireEvent.contextMenu(screen.getByRole("button", { name: "Calm Haven, calmhaven" }));
    fireEvent.click(await screen.findByRole("button", { name: "Forget" }));
    expect(await screen.findByPlaceholderText("yourorg")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Back to your organizations" })).toBeNull();
  });

  it("shows three, then all of them in a sheet that searches past five", async () => {
    loadRememberedOrgs.mockResolvedValue(
      ["Calm Haven", "Maple Grove", "Harbor Health", "Sunrise", "Evergreen", "Willow Creek"].map(
        (name) => ({ name, slug: name.toLowerCase().replace(" ", "") }),
      ),
    );
    render(<LoginScreen />);
    await screen.findByText("Choose your organization.");

    expect(screen.getByText("Harbor Health")).toBeInTheDocument();
    expect(screen.queryByText("Sunrise")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show all 6 organizations" }));
    expect(await screen.findByText("Your organizations")).toBeInTheDocument();
    expect(screen.getByText("Willow Creek")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Find an organization"), { target: { value: "WIL" } });
    expect(screen.queryByText("Sunrise")).not.toBeInTheDocument();
    expect(screen.getByText("Willow Creek")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Find an organization"), { target: { value: "oak" } });
    expect(screen.getByText(/None of your organizations match/)).toBeInTheDocument();
  });

  it("opens an invite link's organization even when the phone knows others", async () => {
    loadLastOrg.mockResolvedValue({ slug: "newplace", name: "New Place", signedIn: false });
    loadRememberedOrgs.mockResolvedValue([
      { slug: "maplegrove", name: "Maple Grove" },
      { slug: "calmhaven", name: "Calm Haven" },
    ]);
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-3", name: "New Place", slug: "newplace" },
    });
    render(<LoginScreen />);

    await waitFor(() => expect(screen.getByText("Sign in to New Place")).toBeInTheDocument());
    expect(screen.queryByText("Choose your organization.")).not.toBeInTheDocument();
  });

  it("opens the terms and the privacy policy from the line under the buttons", async () => {
    const { openedUrls } = await import("../../../test/shims/expo-web-browser");
    openedUrls.length = 0;
    await renderLogin();

    expect(screen.getByText(/By continuing, you agree to DubGrid/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Privacy policy" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Terms of Service" }));
    await waitFor(() => expect(openedUrls.at(-1)?.url).toBe("https://dubgrid.com/terms"));

    fireEvent.click(screen.getByRole("link", { name: "Privacy Policy" }));
    await waitFor(() => expect(openedUrls.at(-1)?.url).toBe("https://dubgrid.com/privacy"));
  });

  // The keyboard should already be up on arrival; the stage only mounts once
  // the privacy choice is settled, so it never rises under the consent sheet.
  // Focus lands a frame after mount, once the field's Done bar is attached.
  it("focuses the organization field on arrival", async () => {
    await renderLogin();

    await waitFor(() => expect(screen.getByPlaceholderText("yourorg")).toHaveFocus());
  });

  it("auto-skips to the credentials stage when the remembered organization resolves", async () => {
    loadLastOrg.mockResolvedValue({ slug: "dubgrid-health", name: null, signedIn: true });
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });

    render(<LoginScreen />);

    expect(screen.getByLabelText("DubGrid logo")).toBeInTheDocument();
    expect(await screen.findByPlaceholderText("Email")).toBeInTheDocument();
    // A remembered organization means this phone has signed in before.
    expect(screen.getByText("Welcome back!")).toBeInTheDocument();
    // The organization's full name, never the slug it was looked up by.
    expect(screen.getByText(/Continue to/)).toBeInTheDocument();
    expect(screen.getByText("DubGrid Health")).toBeInTheDocument();
    expect(screen.queryByText("dubgrid-health")).not.toBeInTheDocument();
    const primaryAction = screen.getByRole("button", { name: "Sign in" });
    const switchOrganization = screen.getByRole("button", { name: "Switch organization" });
    const forgotPassword = screen.getByRole("button", { name: "Forgot password?" });
    expect(primaryAction.compareDocumentPosition(switchOrganization)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(primaryAction.compareDocumentPosition(forgotPassword)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(lookupOrganization).toHaveBeenCalledWith("dubgrid-health");
    // Cache the refreshed name so the next launch has it before the network.
    await waitFor(() => {
      expect(saveLastOrg).toHaveBeenCalledWith(
        expect.objectContaining({ slug: "dubgrid-health", name: "DubGrid Health" }),
      );
    });
  });

  it("names the organization an invite remembered, since nobody has signed in yet", async () => {
    loadLastOrg.mockResolvedValue({ slug: "calmhaven", name: "Calm Haven", signedIn: false });
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "6f1c2d1e-1b7a-4c55-9d2e-3a4b5c6d7e8f",
        name: "Calm Haven",
        slug: "calmhaven",
      },
    });

    render(<LoginScreen />);

    expect(await screen.findByPlaceholderText("Email")).toBeInTheDocument();
    expect(screen.getByText("Sign in to Calm Haven")).toBeInTheDocument();
    expect(screen.queryByText("Welcome back!")).not.toBeInTheDocument();
    // The refreshed name keeps the invite's not-yet-signed-in mark.
    await waitFor(() => {
      expect(saveLastOrg).toHaveBeenCalledWith(
        expect.objectContaining({ slug: "calmhaven", signedIn: false }),
      );
    });
  });

  it("keeps the remembered organization ready for an actionable retry when lookup fails", async () => {
    loadLastOrg.mockResolvedValue({
      slug: "dubgrid-health",
      name: "DubGrid Health",
      signedIn: true,
    });
    lookupOrganization.mockRejectedValue(new Error("Network request failed"));

    render(<LoginScreen />);

    expect(await screen.findByPlaceholderText("yourorg")).toHaveValue("dubgrid-health");
    expect(screen.queryByPlaceholderText("Email")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "We couldn't connect right now. Check your internet connection and try again.",
      ),
    ).toBeInTheDocument();
  });

  // The domain is a last resort for when no name is coming. Showing it while
  // the lookup is still in flight flashes it, then replaces it with the name.
  // The credential form itself shows at once; only signing in waits.
  it("lets Sign in go while the remembered organization is still confirming", async () => {
    loadLastOrg.mockResolvedValue({ slug: "dubgrid-health", name: null, signedIn: true });
    let rejectLookup: (reason: unknown) => void = () => {};
    lookupOrganization.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectLookup = reject;
      }),
    );
    loginToOrganization.mockReturnValue(new Promise(() => {}));

    render(<LoginScreen />);

    fireEvent.change(await screen.findByPlaceholderText("Email"), {
      target: { value: "pat@example.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "correct horse" },
    });
    expect(screen.queryByPlaceholderText("yourorg")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(loginToOrganization).toHaveBeenCalledWith(
      expect.objectContaining({ orgSlug: "dubgrid-health", email: "pat@example.com" }),
    );

    // The sign-in answers for the organization now; a late lookup failure
    // leaves the credential form in place.
    await act(async () => {
      rejectLookup(new Error("Network request failed"));
    });
    expect(screen.queryByPlaceholderText("yourorg")).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email")).toBeInTheDocument();
  });

  it("does not let a stale remembered organization bypass lookup", async () => {
    loadLastOrg.mockResolvedValue({ slug: "dubgrid-health", name: null, signedIn: true });
    lookupOrganization.mockRejectedValue(new Error("Network request failed"));

    render(<LoginScreen />);

    expect(await screen.findByPlaceholderText("yourorg")).toHaveValue("dubgrid-health");
    expect(screen.queryByPlaceholderText("Email")).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "We couldn't connect right now. Check your internet connection and try again.",
      ),
    ).toBeInTheDocument();
  });

  it("does not render entry UI over an already authenticated session", () => {
    useSessionState.mockReturnValue({
      session: { user: { id: "user-1" } },
      accessToken: "active-token",
      isLoading: false,
    });

    render(<LoginScreen />);

    expect(screen.getByText("redirect:/(tabs)/home")).toBeInTheDocument();
    expect(loadLastOrg).not.toHaveBeenCalled();
    expect(lookupOrganization).not.toHaveBeenCalled();
  });

  it("sends an already authenticated session on to the protected route that asked", () => {
    useSessionState.mockReturnValue({
      session: { user: { id: "user-1" } },
      accessToken: "active-token",
      isLoading: false,
    });
    searchParams.next = "/alerts/alert-42";
    try {
      render(<LoginScreen />);
      expect(screen.getByText("redirect:/alerts/alert-42")).toBeInTheDocument();
    } finally {
      delete searchParams.next;
    }
  });

  it("ignores a next that is not an in-app path", () => {
    useSessionState.mockReturnValue({
      session: { user: { id: "user-1" } },
      accessToken: "active-token",
      isLoading: false,
    });
    searchParams.next = "https://evil.example/phish";
    try {
      render(<LoginScreen />);
      expect(screen.getByText("redirect:/(tabs)/home")).toBeInTheDocument();
    } finally {
      delete searchParams.next;
    }
  });

  it("verifies the organization before showing the credential form", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    expect(lookupOrganization).toHaveBeenCalledWith("dubgrid-health");
    // Someone who just typed the organization is signing in to it, as on web.
    await waitFor(() => expect(screen.getByText("Sign in to DubGrid Health")).toBeInTheDocument());
    expect(screen.queryByText("Welcome back!")).not.toBeInTheDocument();
    // The two fields say what to enter, so no line under the title does
    // (owner, 2026-12-22), and the app stands on its own: no web address.
    expect(screen.queryByText("Enter your email and password.")).not.toBeInTheDocument();
    expect(screen.queryByText(/dubgrid\.com/)).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText("Email")).toBeInTheDocument();
    expect(screen.getByText(/By continuing, you agree to DubGrid/)).toBeInTheDocument();
    // Remembered only once a sign-in succeeds, so a later launch that never
    // signed in does not say Welcome back.
    expect(saveLastOrg).not.toHaveBeenCalled();
  });

  it("does not duplicate an active organization lookup", async () => {
    lookupOrganization.mockReturnValue(new Promise(() => undefined));
    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    fireEvent.click(screen.getByText("Continue"));

    expect(lookupOrganization).toHaveBeenCalledTimes(1);
  });

  // Auto-advancing focuses the email field, which raises the keyboard. Doing
  // that while the consent sheet is about to take over puts the keyboard on top
  // of a sheet the user must answer first.
  it("holds back the remembered-organization skip while consent is undecided", async () => {
    isConsentDecisionPending = true;
    loadLastOrg.mockResolvedValue({ slug: "dubgrid-health", name: null, signedIn: true });

    render(<LoginScreen />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(loadLastOrg).not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("yourorg")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Email")).not.toBeInTheDocument();
  });

  it("skips ahead as soon as the consent decision lands", async () => {
    isConsentDecisionPending = true;
    loadLastOrg.mockResolvedValue({ slug: "dubgrid-health", name: null, signedIn: true });
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });

    const view = render(<LoginScreen />);

    isConsentDecisionPending = false;
    view.rerender(<LoginScreen />);

    expect(await screen.findByPlaceholderText("Email")).toBeInTheDocument();
  });

  // The keyboard covers each stage's submit button, and the 2FA stage's numeric
  // keypad has no return key at all, so the screen offers its own way out.
  it("offers a keyboard dismissal on every stage", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });

    await renderLogin();

    // Each field has a bar of its own: a bar shared across fields attached only
    // to the first one, and too late for a field that focused on arrival.
    const barFor = (placeholder: string) => {
      const id = screen
        .getByPlaceholderText(placeholder)
        .getAttribute("data-input-accessory-view-id");
      expect(id).toBeTruthy();
      const bar = document.querySelector<HTMLElement>(`[data-native-id="${id}"]`);
      expect(bar).not.toBeNull();
      expect(within(bar as HTMLElement).getByRole("button", { name: "Done" })).toBeTruthy();
      return id;
    };

    const orgBar = barFor("yourorg");

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");

    expect(new Set([orgBar, barFor("Email"), barFor("Password")]).size).toBe(3);
  });

  // Resetting a password in Safari would strand the user outside a half-filled
  // sign-in; a native screen keeps them inside the app rather than handing
  // them off to the web app in a browser sheet.
  it("routes to the native password reset screen, carrying the typed email", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    routerPush.mockClear();

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "nurse@dubgrid.test" },
    });

    await act(async () => {
      fireEvent.click(screen.getByText("Forgot password?"));
    });

    expect(routerPush).toHaveBeenCalledWith({
      pathname: "/(auth)/forgot-password",
      params: { email: "nurse@dubgrid.test" },
    });
  });

  it("routes a fresh sign-in on to the protected route that asked for it", async () => {
    searchParams.next = "/shift/emp-1/2026-05-04";
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockResolvedValue({
      session: {
        accessToken: "token-next",
        refreshToken: "refresh-next",
        expiresIn: 3600,
        tokenType: "bearer",
      },
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
      user: {
        id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
        email: "staff@dubgrid.com",
        firstName: "Mina",
        lastName: "Diaz",
      },
    });
    getSupabaseClient.mockReturnValue({
      auth: { setSession: vi.fn().mockResolvedValue({ error: null }) },
    } as never);

    try {
      await renderLogin();
      fireEvent.change(screen.getByPlaceholderText("yourorg"), {
        target: { value: "dubgrid-health" },
      });
      fireEvent.click(screen.getByText("Continue"));
      await screen.findByPlaceholderText("Email");
      fireEvent.change(screen.getByPlaceholderText("Email"), {
        target: { value: "staff@dubgrid.com" },
      });
      fireEvent.change(screen.getByPlaceholderText("Password"), {
        target: { value: "super-secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      await waitFor(() => {
        expect(routerReplace).toHaveBeenCalledWith("/shift/emp-1/2026-05-04");
      });
      expect(routerReplace).toHaveBeenCalledTimes(1);
    } finally {
      delete searchParams.next;
    }
  });

  it("signs in successfully and routes into the Home tab", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockResolvedValue({
      session: {
        accessToken: "token-123",
        refreshToken: "refresh-123",
        expiresIn: 3600,
        tokenType: "bearer",
      },
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
      user: {
        id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
        email: "staff@dubgrid.com",
        firstName: "Mina",
        lastName: "Diaz",
      },
    });
    const setSession = vi.fn().mockResolvedValue({
      error: null,
    });
    getSupabaseClient.mockReturnValue({
      auth: {
        setSession,
      },
    } as never);

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    await screen.findByPlaceholderText("Email");
    const passwordInput = screen.getByPlaceholderText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(passwordInput, {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(loginToOrganization).toHaveBeenCalledWith({
        orgSlug: "dubgrid-health",
        email: "staff@dubgrid.com",
        password: "super-secret",
      });
    });
    expect(setSession).toHaveBeenCalledWith({
      access_token: "token-123",
      refresh_token: "refresh-123",
    });
    // AuthSessionProvider owns registration for every newly observed token.
    // LoginScreen must not send a second request during the same handoff.
    expect(registerMobileSessionPresence).not.toHaveBeenCalled();
    expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home");
    // Warmed before the replace, not after it. The tab tree can't draw its tab
    // bar or pick the Home screen without bootstrap, and the launch splash is
    // long spent by now, so arriving without it would blank the screen. The
    // submit button's pending state is what covers this wait.
    expect(getBootstrap).toHaveBeenCalledWith("token-123");
    expect(getBootstrap.mock.invocationCallOrder[0]).toBeLessThan(
      routerReplace.mock.invocationCallOrder[0],
    );
    // The accepted password is kept for Face ID at the first identity check.
    expect(rememberSignInPassword).toHaveBeenCalledWith(null, "super-secret");
  });

  it("still hands off when warming bootstrap fails", async () => {
    getBootstrap.mockRejectedValue(new Error("offline"));
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
      session: { accessToken: "token-123", refreshToken: "refresh-123" },
    });
    const setSession = vi.fn().mockResolvedValue({ data: {}, error: null });
    getSupabaseClient.mockReturnValue({ auth: { setSession } });

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    // A failed warm-up is the tab gate's problem to report, not a reason to
    // strand the user on the login form with a session already stored.
    await waitFor(() => {
      expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home");
    });
    expect(routerReplace).toHaveBeenCalledTimes(1);
  });

  describe("the handoff into the app", () => {
    function deferred<T>() {
      let resolve!: (value: T) => void;
      const promise = new Promise<T>((settle) => {
        resolve = settle;
      });
      return { promise, resolve };
    }

    async function submitCredentials(
      setSession: ReturnType<typeof vi.fn>,
      loginExtras: Record<string, unknown> = {},
    ) {
      lookupOrganization.mockResolvedValue({
        organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
      });
      loginToOrganization.mockResolvedValue({
        organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
        session: { accessToken: "token-123", refreshToken: "refresh-123" },
        ...loginExtras,
      });
      getSupabaseClient.mockReturnValue({ auth: { setSession } });

      const view = await renderLogin();
      fireEvent.change(screen.getByPlaceholderText("yourorg"), {
        target: { value: "dubgrid-health" },
      });
      fireEvent.click(screen.getByText("Continue"));
      await screen.findByPlaceholderText("Email");
      fireEvent.change(screen.getByPlaceholderText("Email"), {
        target: { value: "staff@dubgrid.com" },
      });
      fireEvent.change(screen.getByPlaceholderText("Password"), {
        target: { value: "super-secret" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
      return view;
    }

    it("uses the bootstrap sent with the sign-in instead of asking for it", async () => {
      const sent = { currentOrg: { id: "org-1" }, effectiveRole: "user" };
      const setSession = vi.fn().mockResolvedValue({ data: {}, error: null });

      await submitCredentials(setSession, { bootstrap: sent });

      await waitFor(() => expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home"));
      expect(getBootstrap).not.toHaveBeenCalled();
      expect(
        queryClient
          .getQueryCache()
          .getAll()
          .some((query) => query.state.data === sent),
      ).toBe(true);
    });

    it("requests bootstrap before the session is stored and navigates once both settle", async () => {
      const session = deferred<{ error: null }>();
      const bootstrap = deferred<{ currentOrg: { id: string } }>();
      const setSession = vi.fn(() => session.promise);
      getBootstrap.mockReturnValue(bootstrap.promise);

      await submitCredentials(setSession);

      await waitFor(() => expect(getBootstrap).toHaveBeenCalledWith("token-123"));
      expect(setSession).toHaveBeenCalled();
      // The warm-up starts before the remembered organization is written.
      expect(getBootstrap.mock.invocationCallOrder[0]).toBeLessThan(
        saveLastOrg.mock.invocationCallOrder.at(-1) ?? 0,
      );

      await act(async () => session.resolve({ error: null }));
      expect(routerReplace).not.toHaveBeenCalled();

      await act(async () => bootstrap.resolve({ currentOrg: { id: "org-1" } }));
      await waitFor(() => expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home"));
      expect(routerReplace).toHaveBeenCalledTimes(1);
    });

    it("opens the app only once it knows whether Turn on notifications comes first", async () => {
      const payload = btoa(JSON.stringify({ sub: "user-1" }));
      const decision = deferred<boolean>();
      decideNotificationsStep.mockReturnValueOnce(decision.promise);
      const setSession = vi.fn().mockResolvedValue({ error: null });

      await submitCredentials(setSession, {
        session: { accessToken: `header.${payload}.signature`, refreshToken: "refresh-123" },
        bootstrap: { currentOrg: { id: "org-1" }, effectiveRole: "user" },
      });

      await waitFor(() => expect(setSession).toHaveBeenCalled());
      expect(decideNotificationsStep).toHaveBeenCalledWith("user-1");
      expect(routerReplace).not.toHaveBeenCalled();

      await act(async () => decision.resolve(true));
      await waitFor(() => expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home"));
    });

    it("keeps the pending form, not a redirect, when the session appears mid-handoff", async () => {
      const bootstrap = deferred<{ currentOrg: { id: string } }>();
      getBootstrap.mockReturnValue(bootstrap.promise);
      // What AuthSessionProvider does: `setSession` publishes the session
      // before it resolves, and bootstrap is still on its way.
      const setSession = vi.fn(async () => {
        useSessionState.mockReturnValue({
          session: { access_token: "token-123" },
          accessToken: "token-123",
          isLoading: false,
        });
        return { error: null };
      });

      const view = await submitCredentials(setSession);
      await waitFor(() => expect(setSession).toHaveBeenCalled());
      view.rerender(<LoginScreen />);

      expect(screen.queryByText(/^redirect:/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
      expect(isSignInHandoffPending()).toBe(true);

      await act(async () => bootstrap.resolve({ currentOrg: { id: "org-1" } }));
      await waitFor(() => expect(routerReplace).toHaveBeenCalledTimes(1));
      view.rerender(<LoginScreen />);

      // Still ours until the replace unmounts the screen: no second navigation.
      expect(screen.queryByText(/^redirect:/)).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();

      view.unmount();
      expect(isSignInHandoffPending()).toBe(false);
    });

    it("hands off while the query client believes the device is offline", async () => {
      // After the device sleeps, the online flag can stay false while requests
      // still go through; a paused warm-up never settles and held the form.
      onlineManager.setOnline(false);
      try {
        const setSession = vi.fn().mockResolvedValue({ error: null });

        await submitCredentials(setSession);

        await waitFor(() => expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home"));
        expect(getBootstrap).toHaveBeenCalledWith("token-123");
        expect(routerReplace).toHaveBeenCalledTimes(1);
      } finally {
        onlineManager.setOnline(true);
      }
    });

    it("navigates nowhere and drops the warmed bootstrap when the session is refused", async () => {
      const setSession = vi.fn().mockResolvedValue({
        error: new Error("Session could not be stored"),
      });

      await submitCredentials(setSession);

      await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled());
      expect(getBootstrap).toHaveBeenCalledWith("token-123");
      expect(routerReplace).not.toHaveBeenCalled();
      expect(queryClient.getQueryState(buildBootstrapQueryKey("token-123"))).toBeUndefined();
      expect(isSignInHandoffPending()).toBe(false);
    });
  });

  it("verifies MFA before storing the mobile session", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockResolvedValue({
      session: {
        accessToken: "pending-token",
        refreshToken: "pending-refresh",
        expiresIn: 3600,
        tokenType: "bearer",
      },
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
      user: {
        id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
        email: "staff@dubgrid.com",
        firstName: "Mina",
        lastName: "Diaz",
      },
      mfaRequired: true,
      mfa: {
        factorId: "factor-123",
        friendlyName: "DubGrid Authenticator",
      },
    });
    verifyMobileTotpFactor.mockResolvedValue({
      accessToken: "verified-token",
      refreshToken: "verified-refresh",
      expiresIn: 3600,
      tokenType: "bearer",
    });
    const setSession = vi.fn().mockResolvedValue({
      error: null,
    });
    getSupabaseClient.mockReturnValue({
      auth: {
        setSession,
      },
    } as never);
    // Recording the completed sign-in is audit only: the handoff runs beside
    // it, so one that never answers must not hold the user on this screen.
    recordMobileSignInCompleted.mockReturnValue(new Promise(() => undefined));

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(screen.getByText("Two-factor authentication")).toBeInTheDocument());
    expect(setSession).not.toHaveBeenCalled();

    expect(screen.queryByRole("button", { name: "Verify and sign in" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Verification code"), {
      target: { value: "12345" },
    });
    expect(verifyMobileTotpFactor).not.toHaveBeenCalled();
    // The sixth digit verifies at once: no button to tap.
    fireEvent.change(screen.getByLabelText("Verification code"), {
      target: { value: "123456" },
    });

    await waitFor(() => {
      expect(verifyMobileTotpFactor).toHaveBeenCalledWith({
        session: {
          accessToken: "pending-token",
          refreshToken: "pending-refresh",
          expiresIn: 3600,
          tokenType: "bearer",
        },
        factorId: "factor-123",
        code: "123456",
      });
    });
    expect(setSession).toHaveBeenCalledWith({
      access_token: "verified-token",
      refresh_token: "verified-refresh",
    });
    expect(registerMobileSessionPresence).not.toHaveBeenCalled();
    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith("/(tabs)/home"));
    // The password step was only challenged; the verified session records success.
    expect(recordMobileSignInCompleted).toHaveBeenCalledWith("verified-token");
    // A two-factor account confirms its identity with a code, never Face ID.
    expect(rememberSignInPassword).not.toHaveBeenCalled();
  });

  it("keeps the pending session out of storage when MFA verification fails", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockResolvedValue({
      session: {
        accessToken: "pending-token",
        refreshToken: "pending-refresh",
        expiresIn: 3600,
        tokenType: "bearer",
      },
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
      user: {
        id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
        email: "staff@dubgrid.com",
        firstName: "Mina",
        lastName: "Diaz",
      },
      mfaRequired: true,
      mfa: {
        factorId: "factor-123",
        friendlyName: "DubGrid Authenticator",
      },
    });
    verifyMobileTotpFactor.mockRejectedValue(new Error("That code didn't match"));
    const setSession = vi.fn();
    getSupabaseClient.mockReturnValue({ auth: { setSession } } as never);

    await renderLogin();
    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Two-factor authentication");

    fireEvent.change(screen.getByLabelText("Verification code"), {
      target: { value: "123456" },
    });

    expect(await screen.findByText("That code didn't match")).toBeInTheDocument();
    expect(setSession).not.toHaveBeenCalled();
    expect(routerReplace).not.toHaveBeenCalled();
    // A wrong code clears the boxes for the next try, the error under them.
    expect(screen.getByLabelText("Verification code")).toHaveValue("");
    expect(screen.getByLabelText("Verification code")).toHaveFocus();
  });

  it("shows a returned auth error without navigating", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockRejectedValue(new Error("Invalid email or password"));

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText("Check your email and password and try again."),
    ).toBeInTheDocument();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("tells a suspended person their access is suspended", async () => {
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockRejectedValue(
      new ApiResponseError(
        "Your access has been suspended. Contact your organization admin.",
        403,
        {
          code: "ACCOUNT_SUSPENDED",
        },
      ),
    );

    await renderLogin();
    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "right-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText(
        "Your access to the app is suspended, so you can't sign in right now. Contact your administrator for help.",
      ),
    ).toBeInTheDocument();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("names the day a suspended person gets access back (51g3)", async () => {
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockRejectedValue(
      new ApiResponseError(
        "Your access has been suspended. Contact your organization admin.",
        403,
        {
          code: "ACCOUNT_SUSPENDED",
          suspendedUntil: "2026-11-20",
        },
      ),
    );

    await renderLogin();
    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "right-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText(
        "Your access to the app is suspended. You can sign in again on Fri, Nov 20. Contact your administrator for help.",
      ),
    ).toBeInTheDocument();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("does not duplicate an active credential submission", async () => {
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockReturnValue(new Promise(() => undefined));
    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fireEvent.click(screen.getByRole("button", { name: /sign in/i }));

    expect(loginToOrganization).toHaveBeenCalledTimes(1);
  });

  it("focuses the code field on the code step and gives it a Done bar of its own", async () => {
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockResolvedValue({
      session: { accessToken: "pending-token", refreshToken: "pending-refresh" },
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
      mfaRequired: true,
      mfa: { factorId: "factor-123", friendlyName: "Authenticator" },
    });
    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    fireEvent.change(await screen.findByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    const emailBarId = screen
      .getByPlaceholderText("Email")
      .getAttribute("data-input-accessory-view-id");
    const emailBar = document.querySelector(`[data-native-id="${emailBarId}"]`);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Two-factor authentication");

    const code = screen.getByLabelText("Verification code");
    await waitFor(() => expect(code).toHaveFocus());
    const id = code.getAttribute("data-input-accessory-view-id");
    expect(id).toBeTruthy();
    const bar = document.querySelector<HTMLElement>(`[data-native-id="${id}"]`);
    expect(bar).not.toBeNull();
    expect(within(bar as HTMLElement).getByRole("button", { name: "Done" })).toBeTruthy();
    // A native bar finds its field only when it mounts, so the code step's bar
    // must be a new one, never the email field's reused with a new ID.
    expect(bar).not.toBe(emailBar);
    expect(emailBar?.isConnected).toBe(false);
  });

  it("retains the MFA code after a recoverable connection failure", async () => {
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockResolvedValue({
      session: { accessToken: "pending-token", refreshToken: "pending-refresh" },
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
      mfaRequired: true,
      mfa: { factorId: "factor-123", friendlyName: "Authenticator" },
    });
    verifyMobileTotpFactor.mockRejectedValue(new TypeError("Network request failed"));
    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Two-factor authentication");
    fireEvent.change(screen.getByLabelText("Verification code"), {
      target: { value: "123456" },
    });

    await waitFor(() => expect(verifyMobileTotpFactor).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Verification code")).toHaveValue("123456");
    expect(routerReplace).not.toHaveBeenCalled();

    // With no digit left to type, the kept code goes again from Try again.
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(verifyMobileTotpFactor).toHaveBeenCalledTimes(2));
    expect(verifyMobileTotpFactor).toHaveBeenLastCalledWith(
      expect.objectContaining({ code: "123456" }),
    );
  });

  // A code pasted from a message, or filled in by Messages or a password
  // manager, arrives whole: its digits fill the boxes and verify once.
  it("verifies a pasted or autofilled code once, ignoring anything but its digits", async () => {
    lookupOrganization.mockResolvedValue({
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
    });
    loginToOrganization.mockResolvedValue({
      session: { accessToken: "pending-token", refreshToken: "pending-refresh" },
      organization: { id: "org-1", name: "DubGrid Health", slug: "dubgrid-health" },
      mfaRequired: true,
      mfa: { factorId: "factor-123", friendlyName: "Authenticator" },
    });
    verifyMobileTotpFactor.mockReturnValue(new Promise(() => undefined));
    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));
    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByText("Two-factor authentication");

    const codeInput = screen.getByLabelText("Verification code");
    await waitFor(() => expect(codeInput).toHaveFocus());
    fireEvent.change(codeInput, { target: { value: "Your DubGrid code is 482 915" } });

    await waitFor(() =>
      expect(verifyMobileTotpFactor).toHaveBeenCalledWith(
        expect.objectContaining({ code: "482915" }),
      ),
    );
    expect(codeInput).toHaveValue("482915");
    expect(screen.getByText("Checking your code")).toBeInTheDocument();
    // Input while it checks changes nothing and sends nothing more.
    fireEvent.change(codeInput, { target: { value: "000000" } });
    expect(codeInput).toHaveValue("482915");
    expect(verifyMobileTotpFactor).toHaveBeenCalledTimes(1);
  });

  it("shows an organization lookup error before the credential form", async () => {
    lookupOrganization.mockRejectedValue(
      new Error("We couldn't find that organization. Check the domain and try again."),
    );

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "missing-org" },
    });
    fireEvent.click(screen.getByText("Continue"));

    expect(
      await screen.findByText(
        "We couldn't find that organization. Check the domain and try again.",
      ),
    ).toBeInTheDocument();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("shows client-friendly inline copy for organization lookup network failures", async () => {
    const backendError =
      "We couldn't reach the mobile backend at http://192.168.1.181:3000 (Network request failed). Check EXPO_PUBLIC_API_BASE_URL in apps/mobile/.env.local and make sure your phone can reach that host.";
    lookupOrganization.mockRejectedValue(new Error(backendError));

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    expect(
      await screen.findByText(
        "We couldn't connect right now. Check your internet connection and try again.",
      ),
    ).toBeInTheDocument();
    expect(pushToast).not.toHaveBeenCalled();
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("shows a persistent network toast instead of an inline login error", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockRejectedValue(new Error("Network request failed"));

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(pushToast).toHaveBeenCalledWith({
        tone: "error",
        title: "Network connection issue",
        message: "Check your internet connection and try again.",
        dedupeKey: "network-connection-error",
      });
    });
    expect(screen.queryByText("Couldn't sign in")).not.toBeInTheDocument();
  });

  it("recovers when the mobile session handoff stalls after valid credentials", async () => {
    lookupOrganization.mockResolvedValue({
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
    });
    loginToOrganization.mockResolvedValue({
      session: {
        accessToken: "token-123",
        refreshToken: "refresh-123",
        expiresIn: 3600,
        tokenType: "bearer",
      },
      organization: {
        id: "577a93d3-8f6a-4b45-a93d-b9731122ce11",
        name: "DubGrid Health",
        slug: "dubgrid-health",
      },
      user: {
        id: "8af6f242-c060-4920-a7db-91b4cb66fd26",
        email: "staff@dubgrid.com",
        firstName: "Mina",
        lastName: "Diaz",
      },
    });
    const setSession = vi.fn(() => new Promise(() => {}));
    getSupabaseClient.mockReturnValue({
      auth: {
        setSession,
      },
    } as never);

    await renderLogin();

    fireEvent.change(screen.getByPlaceholderText("yourorg"), {
      target: { value: "dubgrid-health" },
    });
    fireEvent.click(screen.getByText("Continue"));

    await screen.findByPlaceholderText("Email");
    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "staff@dubgrid.com" },
    });
    fireEvent.change(screen.getByPlaceholderText("Password"), {
      target: { value: "super-secret" },
    });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });

    expect(pushToast).toHaveBeenCalledWith({
      tone: "error",
      title: "Network connection issue",
      message: "Check your internet connection and try again.",
      dedupeKey: "network-connection-error",
    });
    expect(routerReplace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });
});
