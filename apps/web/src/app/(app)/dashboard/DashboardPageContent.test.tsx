import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardPageContent from "./DashboardPageContent";
import { useEmployees, useOrganizationData, usePermissions } from "@/hooks";

const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

vi.mock("@/components/RouteGuards", () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/SetupGuard", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/ProgressBar", () => ({
  default: ({ loading }: { loading: boolean }) => (
    <div data-testid="progress" data-loading={String(loading)} />
  ),
}));

vi.mock("@/components/dashboard/DashboardView", () => ({
  default: () => <div data-testid="dashboard-view" />,
}));

vi.mock("@/components/onboarding/OrganizationBootstrapRecovery", () => ({
  default: () => <div data-testid="bootstrap-recovery" />,
}));

vi.mock("@/components/gridmaster/GridmasterPortal", () => ({
  default: () => <div data-testid="gridmaster-portal" />,
}));

vi.mock("@/hooks", () => ({
  usePermissions: vi.fn(),
  useOrganizationData: vi.fn(),
  useEmployees: vi.fn(),
}));

const basePermissions = {
  orgId: "org-1",
  role: "user",
  isLoading: false,
  isGridmaster: false,
  isOnSchedule: true,
  isManagementUser: false,
};

const organizationData = {
  org: { id: "org-1", name: "Acme", timezone: "UTC" },
  focusAreas: [],
  assignments: [],
  shiftCategories: [],
  coverageRequirements: [],
  assignmentLabelMap: new Map(),
  absenceTypeMap: new Map(),
  absenceTypes: [],
  certifications: [],
  orgRoles: [],
  departments: [],
  loading: false,
  loadError: null,
};

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <DashboardPageContent />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(usePermissions).mockReturnValue({ ...basePermissions } as ReturnType<
    typeof usePermissions
  >);
  vi.mocked(useOrganizationData).mockReturnValue(
    organizationData as unknown as ReturnType<typeof useOrganizationData>,
  );
  vi.mocked(useEmployees).mockReturnValue({
    employees: [],
    inactiveEmployees: [],
    loading: false,
  } as unknown as ReturnType<typeof useEmployees>);
});

describe("DashboardPageContent", () => {
  it("redirects a management-only non-admin user to /schedule", () => {
    vi.mocked(usePermissions).mockReturnValue({
      ...basePermissions,
      isOnSchedule: false,
      isManagementUser: true,
    } as ReturnType<typeof usePermissions>);

    renderDashboard();

    expect(mockReplace).toHaveBeenCalledWith("/schedule");
    expect(screen.queryByTestId("dashboard-view")).not.toBeInTheDocument();
  });

  it("does not redirect a scheduled regular user", async () => {
    vi.mocked(usePermissions).mockReturnValue({
      ...basePermissions,
      isOnSchedule: true,
      isManagementUser: true,
    } as ReturnType<typeof usePermissions>);

    renderDashboard();

    expect(mockReplace).not.toHaveBeenCalled();
    expect(await screen.findByTestId("dashboard-view")).toBeInTheDocument();
  });

  it("does not redirect a management-only admin", async () => {
    vi.mocked(usePermissions).mockReturnValue({
      ...basePermissions,
      role: "admin",
      isOnSchedule: false,
      isManagementUser: true,
    } as ReturnType<typeof usePermissions>);

    renderDashboard();

    expect(mockReplace).not.toHaveBeenCalled();
    expect(await screen.findByTestId("dashboard-view")).toBeInTheDocument();
  });

  it("shows the organization's dashboard to a team member who has it open", async () => {
    vi.mocked(usePermissions).mockReturnValue({
      ...basePermissions,
      role: "super_admin",
      teamAccess: ["support"],
      isImpersonating: true,
    } as unknown as ReturnType<typeof usePermissions>);

    renderDashboard();

    expect(await screen.findByTestId("dashboard-view")).toBeInTheDocument();
  });

  it("keeps tenant-safe cached content visible during a warm bootstrap failure", async () => {
    vi.mocked(useOrganizationData).mockReturnValue({
      ...organizationData,
      loadError: "Check your internet connection and try again.",
    } as unknown as ReturnType<typeof useOrganizationData>);

    renderDashboard();

    expect(await screen.findByTestId("dashboard-view")).toBeInTheDocument();
    expect(screen.queryByTestId("bootstrap-recovery")).not.toBeInTheDocument();
  });

  it("shows explicit recovery when a cold bootstrap has no safe organization data", () => {
    vi.mocked(useOrganizationData).mockReturnValue({
      ...organizationData,
      org: null,
      loadError: "Check your internet connection and try again.",
      bootstrapRetryable: true,
    } as unknown as ReturnType<typeof useOrganizationData>);

    renderDashboard();

    expect(screen.getByTestId("bootstrap-recovery")).toBeInTheDocument();
    expect(screen.queryByTestId("dashboard-view")).not.toBeInTheDocument();
  });
});
