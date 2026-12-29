import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GoodbyeWords } from "@/app/(app)/goodbye/GoodbyeWords";
import { AccountDisabledModal } from "@/app/(app)/login/shared";
import { MFAVerify } from "@/components/profile/MFAVerify";
import { PageShell } from "./AuthCard";
import TermsAcceptanceCard from "./TermsAcceptanceCard";
import { TeamHostProvider } from "./TeamHostProvider";
import { nextTeamBackdrop, TEAM_BACKDROP_COOKIE, TEAM_BACKDROPS } from "./team-backdrop";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/login") }));

vi.mock("@/features/account/client", () => ({
  listBrowserMfaFactors: vi.fn(),
  setBrowserSession: vi.fn(),
  verifyBrowserTotpEnrollment: vi.fn(),
  fetchTermsAcceptanceStatus: vi.fn(),
}));

const draw = (page: ReactNode, teamHost: boolean) =>
  render(<TeamHostProvider value={teamHost}>{page}</TeamHostProvider>);

describe("the team's sign-in pages", () => {
  it("name Gridmaster only at the team's address", () => {
    const { unmount } = draw(<PageShell>Form</PageShell>, true);
    expect(screen.getByText("Gridmaster")).toBeInTheDocument();
    unmount();
    draw(<PageShell>Form</PageShell>, false);
    expect(screen.queryByText("Gridmaster")).not.toBeInTheDocument();
  });

  it("link to the policies without asking the team to agree again", () => {
    const { unmount } = draw(<PageShell signInDisclaimer>Form</PageShell>, true);
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Terms of Service",
      "Privacy Policy",
      "Cookie Policy",
    ]);
    expect(screen.queryByText(/By continuing/)).not.toBeInTheDocument();
    unmount();
    draw(<PageShell signInDisclaimer>Form</PageShell>, false);
    expect(screen.getByText(/By continuing, I agree/)).toBeInTheDocument();
  });

  it("say who can reset a lost authenticator, and return to the code", () => {
    draw(<MFAVerify factorId="factor" onVerified={vi.fn()} onCancel={vi.fn()} />, true);
    fireEvent.click(screen.getByRole("button", { name: "Can't use your authenticator app?" }));
    expect(screen.getByRole("heading", { name: "Get back into your account" })).toBeInTheDocument();
    expect(screen.getByText("Ask another Owner")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to the code" }));
    expect(screen.getByLabelText("6-digit code")).toBeInTheDocument();
  });

  it("never offer an organization's people the team's help", () => {
    draw(<MFAVerify factorId="factor" onVerified={vi.fn()} onCancel={vi.fn()} />, false);
    expect(screen.queryByRole("button", { name: /authenticator app/ })).not.toBeInTheDocument();
  });

  it("say why they signed someone out", () => {
    draw(<GoodbyeWords headline="Bye" subline="Out" reason="inactivity" />, true);
    expect(screen.getByText(/no activity for 30 minutes/)).toBeInTheDocument();
    expect(screen.queryByText("Bye")).not.toBeInTheDocument();
  });

  it("send a deactivated team member to the team, not to an organization", () => {
    draw(<AccountDisabledModal forTeam onClose={vi.fn()} />, true);
    expect(screen.getByText(/Contact an Owner or an Administrator/)).toBeInTheDocument();
    expect(screen.queryByText(/organization/)).not.toBeInTheDocument();
  });
});

describe("the background behind them", () => {
  const nav = vi.mocked(usePathname);
  const shown = () => document.querySelector("[data-backdrop]")?.getAttribute("data-backdrop");

  it("is the server's choice, and changes on signing out and back in", () => {
    nav.mockReturnValue("/login");
    const page = (
      <TeamHostProvider value backdrop="panels">
        <PageShell>Form</PageShell>
      </TeamHostProvider>
    );
    const { rerender } = render(page);
    expect(shown()).toBe("panels");
    expect(document.cookie).toContain(`${TEAM_BACKDROP_COOKIE}=panels`);

    const move = (path: string) => {
      nav.mockReturnValue(path);
      rerender(
        <TeamHostProvider value backdrop="panels">
          <PageShell>Form</PageShell>
        </TeamHostProvider>,
      );
      return shown();
    };
    expect(move("/forgot-password")).toBe("panels");
    const out = move("/goodbye");
    expect(out).not.toBe("panels");
    expect(document.cookie).toContain(`${TEAM_BACKDROP_COOKIE}=${out}`);
    expect(move("/login")).not.toBe(out);
  });

  it("never repeats, and reaches every other one", () => {
    for (const last of TEAM_BACKDROPS) {
      const next = new Set([0, 0.4, 0.99].map((roll) => nextTeamBackdrop(last, () => roll)));
      expect(next).toEqual(new Set(TEAM_BACKDROPS.filter((kind) => kind !== last)));
    }
    expect(TEAM_BACKDROPS).toContain(nextTeamBackdrop("unknown", () => 0.99));
  });
});

describe("the terms", () => {
  it("are called updated only for someone who accepted an earlier version", () => {
    const onSignOut = vi.fn();
    const { rerender } = render(
      <TermsAcceptanceCard onAccept={vi.fn()} updated={false} onSignOut={onSignOut} />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
    rerender(<TermsAcceptanceCard onAccept={vi.fn()} updated />);
    expect(screen.getByRole("heading", { name: "Updated Terms of Service" })).toBeInTheDocument();
  });
});
