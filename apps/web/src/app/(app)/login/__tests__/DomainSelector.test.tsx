/**
 * DomainSelector validates the subdomain (reserved words client-side,
 * existence server-side via /api/validate-domain) BEFORE redirecting —
 * landing on a broken "organization not found" page after a full page
 * reload is worse than a one-tick delay here up front.
 */
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import DomainSelector from "@/app/(app)/login/DomainSelector";
import { RequestTimeoutError } from "@/lib/fetch-with-timeout";
import type { MockFn } from "@/__tests__/helpers/mock-fn";

vi.mock("@/components/RouteGuards", () => ({
  PublicRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const mockToastError = vi.fn();
vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => mockToastError(...args) },
}));

// The subdomain is a separate origin, so the redirect has to carry the theme.
// Defaults to undefined, matching next-themes before it has mounted.
let mockTheme: string | undefined;
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: mockTheme, setTheme: vi.fn() }),
}));

function submitSlug(slug: string) {
  act(() => {
    const input = screen.getByLabelText("Organization domain");
    fireEvent.change(input, { target: { value: slug } });
    fireEvent.submit(input.closest("form")!);
  });
}

describe("DomainSelector", () => {
  let hrefSetter: MockFn;

  beforeEach(() => {
    // Vitest 4 hands back the same fetch spy, so restore it between tests.
    vi.restoreAllMocks();
    hrefSetter = vi.fn();
    mockTheme = undefined;
    mockToastError.mockReset();
    Object.defineProperty(window, "location", {
      value: {
        host: "localhost",
        hostname: "localhost",
        protocol: "https:",
        port: "",
        pathname: "/login",
        search: "",
        get href() {
          return "";
        },
        set href(v: string) {
          hrefSetter(v);
        },
      },
      writable: true,
      configurable: true,
    });
  });

  it("explains why, when a subdomain's /login sent the user back here", async () => {
    // The subdomain page redirects rather than rendering a sign-in form for an
    // organization that doesn't exist, so this is where the user finds out.
    window.location.search = "?org_not_found=1";
    const replaceState = vi.spyOn(window.history, "replaceState");

    render(<DomainSelector />);

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith(
        "No organization found for that domain. Check it and try again.",
        { id: "login-error" },
      );
    });
    // Param stripped, so a refresh doesn't re-accuse a corrected subdomain.
    expect(replaceState).toHaveBeenCalledWith({}, "", "/login");
    replaceState.mockRestore();
  });

  it("says nothing on a normal visit", () => {
    render(<DomainSelector />);
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("blocks a reserved word (gridmaster) without calling validate-domain or redirecting", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<DomainSelector />);
    submitSlug("gridmaster");

    expect(
      screen.getByText("That domain isn't available. Check it and try again."),
    ).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(hrefSetter).not.toHaveBeenCalled();
  });

  it("blocks other reserved words (www, api, admin, login, status, app)", () => {
    render(<DomainSelector />);
    for (const word of ["www", "api", "admin", "login", "status", "app"]) {
      submitSlug(word);
      expect(hrefSetter).not.toHaveBeenCalled();
    }
  });

  it("validates existence before redirecting, without forwarding the org name", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ valid: true, name: "Acme Co" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<DomainSelector />);
    submitSlug("acme");

    await waitFor(() => {
      expect(hrefSetter).toHaveBeenCalledWith("https://acme.localhost/login?verified=1");
    });
  });

  it("hands the theme over to the subdomain, which has its own localStorage", async () => {
    mockTheme = "light";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ valid: true, name: "Acme Co" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<DomainSelector />);
    submitSlug("acme");

    await waitFor(() => {
      expect(hrefSetter).toHaveBeenCalledWith(
        "https://acme.localhost/login?verified=1&theme=light",
      );
    });
  });

  it("hands the theme to the hidden Gridmaster entry, which is another origin too", () => {
    mockTheme = "dark";
    render(<DomainSelector />);
    const logo = document.querySelector(".dg-auth-logo-block")!;
    act(() => {
      for (let tap = 0; tap < 5; tap += 1) fireEvent.click(logo);
    });
    expect(hrefSetter).toHaveBeenCalledWith("https://gridmaster.localhost/login?theme=dark");
  });

  it("shows a toast and does not redirect when the subdomain doesn't exist", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ valid: false, name: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    render(<DomainSelector />);
    submitSlug("nonexistent");

    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith(
        "No organization found for that domain. Check it and try again.",
        { id: "login-error" },
      );
    });
    expect(hrefSetter).not.toHaveBeenCalled();
  });

  it("uses safe recovery copy for timeout and temporary server failures", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new RequestTimeoutError(8_000))
      .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }));

    render(<DomainSelector />);
    submitSlug("calmhaven");
    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith(
        "That took too long. Check your connection and try again.",
        { id: "login-error" },
      );
    });

    submitSlug("calmhaven");
    await waitFor(() => {
      expect(mockToastError).toHaveBeenCalledWith(
        "We can't reach DubGrid right now. Try again in a moment.",
        { id: "login-error" },
      );
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(hrefSetter).not.toHaveBeenCalled();
  });

  it("does not start a duplicate lookup while one is pending", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));

    render(<DomainSelector />);
    const input = screen.getByLabelText("Organization domain");
    fireEvent.change(input, { target: { value: "calmhaven" } });
    const form = input.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  describe("organizations this browser has signed in to", () => {
    const recents = [
      { slug: "calmhaven", name: "Calm Haven" },
      { slug: "maplegrove", name: "Maple Grove Care" },
    ];

    beforeEach(() => {
      document.cookie = "dg-recent-orgs=; Max-Age=0; Path=/";
    });

    it("opens on the list, and a row goes straight to that organization's sign-in", () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      render(<DomainSelector recentOrganizations={recents} />);

      expect(screen.queryByLabelText("Organization domain")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /^Maple Grove Care/ }));

      // The domain was already found once, so no lookup stands in the way.
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(hrefSetter).toHaveBeenCalledWith("https://maplegrove.localhost/login?verified=1");
    });

    it("forgets one organization, and opens the field once none is left", () => {
      document.cookie = `dg-recent-orgs=${encodeURIComponent(JSON.stringify(recents))}; Path=/`;
      render(<DomainSelector recentOrganizations={recents} />);
      expect(screen.getByText("Choose your organization.")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Forget Calm Haven" }));
      expect(screen.queryByRole("button", { name: /^Calm Haven/ })).toBeNull();
      expect(screen.getByText("Continue to your organization.")).toBeTruthy();
      expect(decodeURIComponent(document.cookie)).toContain("maplegrove");
      expect(decodeURIComponent(document.cookie)).not.toContain("calmhaven");

      fireEvent.click(screen.getByRole("button", { name: "Forget Maple Grove Care" }));
      expect(screen.getByLabelText("Organization domain")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Back to your organizations" })).toBeNull();
    });

    it("switches to the field and back", () => {
      render(<DomainSelector recentOrganizations={recents} />);

      fireEvent.click(screen.getByRole("button", { name: "Use another organization" }));
      expect(screen.getByLabelText("Organization domain")).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Back to your organizations" }));
      expect(screen.getByRole("button", { name: /^Calm Haven/ })).toBeTruthy();
    });
  });

  it("sends the domain by email and says so the same way for any address", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 200 }));
    render(<DomainSelector />);

    fireEvent.click(screen.getByRole("button", { name: "Need help finding your domain?" }));
    expect(screen.getByText("From your manager or a coworker")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Or get it by email"), {
      target: { value: "nurse@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email me" }));

    await screen.findByText("Check your email");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/domain-reminder",
      expect.objectContaining({ body: JSON.stringify({ email: "nurse@example.com" }) }),
    );
  });

  it("asks for a real address before sending", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(<DomainSelector />);

    fireEvent.click(screen.getByRole("button", { name: "Need help finding your domain?" }));
    fireEvent.change(screen.getByLabelText("Or get it by email"), { target: { value: "nurse" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me" }));

    expect(screen.getByText("Enter a valid email address.")).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
