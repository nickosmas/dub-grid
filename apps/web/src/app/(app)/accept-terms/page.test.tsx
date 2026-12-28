import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  consumeAuthTransition,
  isAuthTransitionPending,
  markAuthTransition,
} from "@/lib/auth-transition";
import AcceptTermsPage from "./page";

const replace = vi.fn();
const recordCurrentTermsAcceptance = vi.fn();
const signOutFromBrowser = vi.fn();
const toastError = vi.fn();
let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => searchParams,
}));
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));
let mockUser: { id: string } | null = { id: "calm-haven-user" };
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}));
vi.mock("@/hooks", () => ({
  useLogout: () => ({ signOut: vi.fn() }),
  useTermsAcceptanceStatus: () => ({
    data: { acceptedCurrentTerms: false },
    isLoading: false,
  }),
}));
vi.mock("@/features/account/client", () => ({
  recordCurrentTermsAcceptance: (...args: unknown[]) => recordCurrentTermsAcceptance(...args),
  signOutFromBrowser: (...args: unknown[]) => signOutFromBrowser(...args),
}));
vi.mock("@/components/auth/TermsAcceptanceCard", () => ({
  default: ({ onAccept, loading }: { onAccept: () => void; loading: boolean }) => (
    <button type="button" onClick={onAccept} disabled={loading}>
      Accept and continue
    </button>
  ),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AcceptTermsPage />
    </QueryClientProvider>,
  );
}

describe("AcceptTermsPage recovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    recordCurrentTermsAcceptance.mockResolvedValue({ success: true });
    signOutFromBrowser.mockResolvedValue(undefined);
  });

  it("falls back to the dashboard when the next value is external", async () => {
    searchParams = new URLSearchParams("next=https://evil.example");
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Accept and continue" }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
  });

  it("waits for a slow successful acceptance before navigating", async () => {
    let resolveAcceptance: ((value: { success: true }) => void) | undefined;
    recordCurrentTermsAcceptance.mockReturnValue(
      new Promise((resolve) => {
        resolveAcceptance = resolve;
      }),
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Accept and continue" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Accept and continue" })).toBeDisabled();
    });
    expect(replace).not.toHaveBeenCalled();
    resolveAcceptance?.({ success: true });

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
  });

  it("uses safe recovery copy, re-enables retry, and prevents duplicate acceptance", async () => {
    let rejectAcceptance: ((error: unknown) => void) | undefined;
    recordCurrentTermsAcceptance.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectAcceptance = reject;
      }),
    );
    renderPage();
    const button = screen.getByRole("button", { name: "Accept and continue" });
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(recordCurrentTermsAcceptance).toHaveBeenCalledTimes(1));
    rejectAcceptance?.({ status: 503, message: "private provider detail" });

    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith("We can't reach DubGrid right now. Try again.");
    });
    expect(screen.queryByText("private provider detail")).not.toBeInTheDocument();
    expect(button).toBeEnabled();
    expect(signOutFromBrowser).not.toHaveBeenCalled();
  });
});

describe("AcceptTermsPage in a sign-in handoff", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams();
    mockUser = { id: "calm-haven-user" };
    recordCurrentTermsAcceptance.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    consumeAuthTransition();
  });

  it("waits for a sign-in's session instead of sending it back to /login", () => {
    markAuthTransition();
    mockUser = null;

    renderPage();

    expect(screen.getByRole("main")).toHaveTextContent("Signing you in");
    expect(replace).not.toHaveBeenCalled();
  });

  it("still sends a signed-out visit to /login", async () => {
    mockUser = null;
    renderPage();
    await waitFor(() => expect(replace).toHaveBeenCalledWith(expect.stringMatching(/^\/login/)));
  });

  it("ends the handoff once the card shows, and starts a new one on acceptance", async () => {
    markAuthTransition();
    renderPage();

    await waitFor(() => expect(isAuthTransitionPending()).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Accept and continue" }));

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/dashboard"));
    expect(isAuthTransitionPending()).toBe(true);
  });
});
