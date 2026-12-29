import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformAccess } from "@dubgrid/authz";
import { TestPortal } from "./portal-test-utils";

const client = vi.hoisted(() => {
  const asked: string[] = [];
  const never = (name: string) => () => {
    asked.push(name);
    return new Promise(() => {});
  };
  const names = [
    "fetchAuditLogDayCounts",
    "fetchGridmasterBillingHistory",
    "fetchGridmasterBilling",
    "fetchGridmasterCompliance",
    "fetchGridmasterDashboardData",
    "fetchGridmasterImpersonationHistory",
    "fetchGridmasterOrgHealth",
    "fetchGridmasterOverview",
    "fetchGridmasterSecurity",
    "fetchGridmasterUsers",
    "fetchOrganizationViewHistory",
    "fetchPlatformFeatureFlags",
    "fetchPlatformJobs",
    "fetchPlatformOrganizations",
    "fetchPlatformTeam",
    "fetchUndeliveredInvitations",
    "fetchProblems",
    "searchGridmasterStaff",
  ];
  return { asked, module: Object.fromEntries(names.map((name) => [name, never(name)])) };
});
vi.mock("@/features/gridmaster/client", () => client.module);

import PortalHome from "./PortalHome";

function renderHome(access: PlatformAccess) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <TestPortal role={access} start={{ page: "home" }}>
        {() => <PortalHome />}
      </TestPortal>
    </QueryClientProvider>,
  );
}

describe("Home", () => {
  beforeEach(() => {
    client.asked.length = 0;
    localStorage.clear();
    vi.stubGlobal("fetch", () => new Promise(() => {}));
  });

  // Every one of these is a page the role already reaches, so none is refused.
  it.each([
    ["support", ["fetchProblems", "fetchUndeliveredInvitations"]],
    [
      "security",
      [
        "fetchAuditLogDayCounts",
        "fetchGridmasterCompliance",
        "fetchGridmasterImpersonationHistory",
        "fetchGridmasterSecurity",
        "fetchOrganizationViewHistory",
        "fetchProblems",
      ],
    ],
    ["operations", ["fetchGridmasterOrgHealth", "fetchUndeliveredInvitations"]],
    ["billing", ["fetchGridmasterBilling", "fetchGridmasterBillingHistory", "fetchProblems"]],
    ["engineering", ["fetchPlatformFeatureFlags", "fetchPlatformJobs"]],
  ] as const)("asks only for what %s may read", (role, expected) => {
    renderHome([role]);
    expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
    expect([...new Set(client.asked)].sort()).toEqual(expected);
  });

  it("holds each job's part for someone with two", () => {
    renderHome(["operations", "engineering"]);
    expect(screen.getByText("Setup not finished")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Service health" })).toBeInTheDocument();
  });
});
