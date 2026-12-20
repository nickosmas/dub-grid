import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GoodbyePage from "./page";

vi.mock("@/components/auth/AuthCard", () => ({
  PageShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("./RunLogoutTeardown", () => ({ RunLogoutTeardown: () => null }));
vi.mock("@/components/auth/ApexLandingLink", () => ({
  ApexLandingLink: ({ children }: { children: ReactNode }) => (
    <a href="http://localhost:3000/" data-apex-landing="true">
      {children}
    </a>
  ),
}));

describe("GoodbyePage navigation", () => {
  // An organization's own root opens its app, so the logo has to leave for the apex.
  it("sends its logo to the DubGrid homepage on the apex", async () => {
    render(await GoodbyePage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link")).toHaveAttribute("data-apex-landing", "true");
  });
});
