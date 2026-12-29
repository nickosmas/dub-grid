import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import GridmasterPersonView from "@/components/gridmaster/person/GridmasterPersonView";
import type { GridmasterPersonTarget } from "@/features/gridmaster/client";
import type {
  GridmasterPersonRecord,
  GridmasterStaffRecord,
} from "@/features/gridmaster/person-record";
import type { PlatformTeamRole } from "@dubgrid/authz";
import type { PersonTab } from "@/features/gridmaster/portal-areas";
import { TestPortal } from "@/components/gridmaster/portal/portal-test-utils";
import type { Invitation } from "@/types";

const SAFARI_ON_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";

const fetchGridmasterPerson = vi.fn();
const forceLogoutGridmasterUser = vi.fn();
const sendGridmasterPasswordReset = vi.fn();
const terminateGridmasterUser = vi.fn();
const reinstateGridmasterUser = vi.fn();
const updateGridmasterUserActivation = vi.fn();
const updateGridmasterPersonName = vi.fn();
const changeGridmasterPersonEmail = vi.fn();
const runGridmasterPersonSecurityAction = vi.fn();
const resetGridmasterPersonTwoFactor = vi.fn();
const requireCredentialAssurance = vi.fn();
const stepUpRun = vi.fn();
const fetchGridmasterPersonNotifications = vi.fn();
const fetchGridmasterStaffActivity = vi.fn();

vi.mock("@/features/gridmaster/client", () => ({
  fetchPlatformOrganizations: async () => ({ organizations: [] }),
  fetchGridmasterPerson: (...args: unknown[]) => fetchGridmasterPerson(...args),
  forceLogoutGridmasterUser: (...args: unknown[]) => forceLogoutGridmasterUser(...args),
  sendGridmasterPasswordReset: (...args: unknown[]) => sendGridmasterPasswordReset(...args),
  terminateGridmasterUser: (...args: unknown[]) => terminateGridmasterUser(...args),
  reinstateGridmasterUser: (...args: unknown[]) => reinstateGridmasterUser(...args),
  updateGridmasterUserActivation: (...args: unknown[]) => updateGridmasterUserActivation(...args),
  updateGridmasterPersonName: (...args: unknown[]) => updateGridmasterPersonName(...args),
  changeGridmasterPersonEmail: (...args: unknown[]) => changeGridmasterPersonEmail(...args),
  runGridmasterPersonSecurityAction: (...args: unknown[]) =>
    runGridmasterPersonSecurityAction(...args),
  resetGridmasterPersonTwoFactor: (...args: unknown[]) => resetGridmasterPersonTwoFactor(...args),
  fetchGridmasterPersonNotifications: (...args: unknown[]) =>
    fetchGridmasterPersonNotifications(...args),
  fetchGridmasterStaffActivity: (...args: unknown[]) => fetchGridmasterStaffActivity(...args),
}));
const stepUpState = vi.hoisted(() => ({ dialog: null as unknown }));
vi.mock("@/hooks/useStepUpAction", () => ({
  useStepUpAction: () => ({ run: stepUpRun, dialog: stepUpState.dialog }),
}));
vi.mock("@/features/account/client", () => ({
  requireCredentialAssurance: (...args: unknown[]) => requireCredentialAssurance(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

const USER = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const GRIDMASTER = "33333333-3333-4333-8333-333333333333";
const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FUTURE = "2099-01-01T12:00:00.000Z";
const BIRCH = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function staffRecord(overrides: Partial<GridmasterStaffRecord> = {}): GridmasterStaffRecord {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    orgId: ORG,
    employeeNumber: 7,
    firstName: "Ada",
    lastName: "Lovelace",
    employmentType: "part_time",
    status: "inactive",
    statusChangedAt: "2026-08-01T00:00:00.000Z",
    statusNote: "On leave",
    certificationId: 2,
    roleIds: [8],
    seniority: 3,
    focusAreaIds: [5],
    phone: "555-0100",
    email: "ada@example.com",
    contactNotes: "Prefers text",
    archivedAt: null,
    userId: USER,
    departmentIds: [3],
    deptAdminIds: [3],
    version: 4,
    createdAt: "2026-01-01T00:00:00.000Z",
    createdBy: ADMIN,
    updatedBy: ADMIN,
    updatedAt: "2026-02-01T00:00:00.000Z",
    ...overrides,
  };
}

function invitationRecord(overrides: Partial<Invitation>): Invitation {
  return {
    id: "inv",
    orgId: ORG,
    invitedBy: ADMIN,
    email: "ada@example.com",
    roleToAssign: "user",
    expiresAt: FUTURE,
    acceptedAt: null,
    revokedAt: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: null,
    employeeId: null,
    ...overrides,
  };
}

function linkedRecord(overrides: Partial<GridmasterPersonRecord> = {}): GridmasterPersonRecord {
  return {
    deleted: null,
    earlierAccounts: [],
    account: {
      userId: USER,
      email: "ada@example.com",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSignInAt: "2026-09-25T08:00:00.000Z",
      emailConfirmedAt: "2026-01-01T00:00:00.000Z",
    },
    profile: {
      firstName: "Ada",
      lastName: "Lovelace",
      platformRole: "none",
      isInternal: false,
      mfaEnabled: true,
      termsVersion: "2026-05",
      termsAcceptedAt: "2026-01-03T00:00:00.000Z",
      scheduledDeletionAt: null,
      deactivationWarnedAt: null,
      deactivatedAt: null,
      deactivatedBy: null,
      terminatedAt: null,
      terminatedBy: null,
      terminatedReason: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-03T00:00:00.000Z",
    },
    termsAcceptances: [
      {
        version: "2026-05",
        acceptedAt: "2026-01-03T00:00:00.000Z",
        userAgent: SAFARI_ON_MAC,
      },
    ],
    cookieConsents: [
      {
        version: "1",
        consent: { essential: true, analytics: false },
        createdAt: "2026-01-03T00:00:00.000Z",
        userAgent: null,
      },
    ],
    liveImpersonation: null,
    loginLock: null,
    security: {
      twoFactor: { enabled: false, reenrollRequiredAt: null, factors: [] },
      knownDevices: [],
    },
    sessions: { sessions: [], pushDevices: [], calendarFeeds: [] },
    organizations: [
      {
        org: { id: ORG, name: "Calm Haven", slug: "calmhaven" },
        timeZone: "America/Los_Angeles",
        absenceTypes: [],
        choices: { focusAreas: [], certifications: [], roles: [] },
        terminology: {
          focusAreaLabel: "Wings",
          certificationLabel: "Skill Levels",
          roleLabel: "Positions",
          departmentLabel: "Units",
        },
        names: {
          departments: { 3: "Nursing" },
          focusAreas: { 5: "East Wing" },
          roles: { 8: "Charge" },
          certifications: { 2: "RN" },
        },
        membership: {
          id: "m-1",
          orgRole: "admin",
          adminPermissions: null,
          joinedAt: "2026-01-03T00:00:00.000Z",
          scheduleLastViewedAt: null,
          archivedAt: null,
          archivedBy: null,
          departmentIds: [],
          deptAdminIds: [],
          phone: null,
          onboardingCompletedAt: null,
          tooltipToursCompleted: {},
          updatedAt: "2026-01-03T00:00:00.000Z",
        },
        employees: [],
        invitations: [],
      },
    ],
    actors: { [ADMIN]: "admin@example.com", [GRIDMASTER]: "gm@dubgrid.com" },
    ...overrides,
  };
}

function renderView(
  record: GridmasterPersonRecord,
  target: GridmasterPersonTarget = { kind: "user", userId: USER },
  { tab, role, orgId }: { tab?: PersonTab; role?: PlatformTeamRole; orgId?: string } = {},
) {
  fetchGridmasterPerson.mockResolvedValue({ person: record });
  fetchGridmasterPersonNotifications.mockResolvedValue({
    notifications: { preferences: null, notifications: [] },
  });
  const back = vi.fn();
  const go = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <TestPortal role={role} start={{ page: "person", target, tab, orgId }} go={go} back={back}>
        {(place) => (
          <GridmasterPersonView
            target={target}
            tab={place.page === "person" ? place.tab : undefined}
            orgId={place.page === "person" ? place.orgId : undefined}
          />
        )}
      </TestPortal>
    </QueryClientProvider>
  );
  const view = render(tree());
  return { back, go, rerender: () => view.rerender(tree()) };
}

const onTab = (tab: PersonTab) => [undefined, { tab }] as const;

describe("GridmasterPersonView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stepUpState.dialog = null;
    stepUpRun.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("fresh-token");
      return true;
    });
    requireCredentialAssurance.mockResolvedValue({ success: true });
    forceLogoutGridmasterUser.mockResolvedValue({ success: true });
    terminateGridmasterUser.mockResolvedValue({ success: true, sessionsEnded: true });
  });

  it("shows who the person is and every account state badge", async () => {
    renderView(
      linkedRecord({
        profile: {
          ...linkedRecord().profile!,
          deactivatedAt: "2026-09-01T00:00:00.000Z",
          deactivatedBy: ADMIN,
          scheduledDeletionAt: "2026-10-01T00:00:00.000Z",
        },
        loginLock: { locked: true, resetsAt: "2026-09-26T12:15:00.000Z" },
        liveImpersonation: {
          gridmasterId: GRIDMASTER,
          orgId: ORG,
          startedAt: "2026-09-26T10:00:00.000Z",
          expiresAt: FUTURE,
        },
      }),
    );

    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument();
    const states = screen.getByLabelText("Account state");
    expect(within(states).getByText(/^Deactivated/)).toBeInTheDocument();
    expect(within(states).getByText(/^Deletion scheduled/)).toBeInTheDocument();
    expect(within(states).getByText("Sign-in locked")).toBeInTheDocument();
    expect(within(states).getByText("Being impersonated")).toBeInTheDocument();
    expect(screen.getByText(/by admin@example\.com/)).toBeInTheDocument();
  });

  it("shows the sign-in record, profile and consent history", async () => {
    renderView(linkedRecord());

    expect(await screen.findByText("Email")).toBeInTheDocument();
    expect(screen.getAllByText("ada@example.com").length).toBeGreaterThan(0);
    expect(screen.getByText("Accepted terms 2026-05")).toBeInTheDocument();
    expect(screen.getByText("Safari on Mac")).toBeInTheDocument();
    expect(screen.queryByText(SAFARI_ON_MAC)).toBeNull();
    expect(screen.getByText(/Cookies: Essential, analytics off/)).toBeInTheDocument();
  });

  it("reads a staff record with no account without offering account actions", async () => {
    renderView(
      linkedRecord({ account: null, profile: null, termsAcceptances: [], cookieConsents: [] }),
      {
        kind: "staff",
        employeeId: "44444444-4444-4444-8444-444444444444",
      },
    );

    expect(await screen.findByText(/never got an account/)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Devices" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminate" })).not.toBeInTheDocument();
    expect(fetchGridmasterPerson).toHaveBeenCalledWith({
      kind: "staff",
      employeeId: "44444444-4444-4444-8444-444444444444",
    });
  });

  it("runs force logout through step-up after the credential check", async () => {
    renderView(linkedRecord(), ...onTab("devices"));

    fireEvent.click(await screen.findByRole("button", { name: "End all sessions" }));
    fireEvent.click(
      within(
        screen.getByRole("alertdialog", { name: "End every session for this person?" }),
      ).getByRole("button", {
        name: "End all sessions",
      }),
    );

    await waitFor(() =>
      expect(forceLogoutGridmasterUser).toHaveBeenCalledWith(USER, "fresh-token"),
    );
    expect(requireCredentialAssurance.mock.invocationCallOrder[0]).toBeLessThan(
      forceLogoutGridmasterUser.mock.invocationCallOrder[0],
    );
    expect(toast.success).toHaveBeenCalledWith("Sessions ended");
  });

  it("refreshes the person's other sections after an action, not only the record (F-91)", async () => {
    renderView(linkedRecord(), ...onTab("notifications"));
    await waitFor(() => expect(fetchGridmasterPersonNotifications).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("tab", { name: "Devices" }));

    fireEvent.click(await screen.findByRole("button", { name: "End all sessions" }));
    fireEvent.click(
      within(
        screen.getByRole("alertdialog", { name: "End every session for this person?" }),
      ).getByRole("button", {
        name: "End all sessions",
      }),
    );

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("tab", { name: "Notifications" }));
    await waitFor(() => expect(fetchGridmasterPersonNotifications).toHaveBeenCalledTimes(2));
  });

  it("changes nothing when step-up is cancelled", async () => {
    stepUpRun.mockResolvedValueOnce(false);
    renderView(linkedRecord(), ...onTab("devices"));

    fireEvent.click(await screen.findByRole("button", { name: "End all sessions" }));
    fireEvent.click(
      within(
        screen.getByRole("alertdialog", { name: "End every session for this person?" }),
      ).getByRole("button", {
        name: "End all sessions",
      }),
    );

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(forceLogoutGridmasterUser).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("goes back and impersonates in any of the person's active organizations", async () => {
    const [home] = linkedRecord().organizations;
    const elsewhere = (id: string, archivedAt: string | null) => ({
      ...home!,
      org: { id, name: id, slug: null },
      membership: { ...home!.membership!, archivedAt },
      employees: [],
      invitations: [],
    });
    const { back, go } = renderView(
      linkedRecord({
        organizations: [
          home!,
          elsewhere(BIRCH, null),
          elsewhere("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "2026-06-01T00:00:00.000Z"),
        ],
      }),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Impersonate" }));
    expect(go).toHaveBeenCalledWith({ page: "impersonate", userId: USER, orgIds: [ORG, BIRCH] });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(back).toHaveBeenCalled();
  });

  it("shows one organization's schedule at a time, starting with the one they were opened from", async () => {
    const home = { ...linkedRecord().organizations[0]!, employees: [staffRecord()] };
    const birch = {
      ...home,
      org: { id: BIRCH, name: "Birch Court", slug: null },
      employees: [staffRecord({ id: "emp-birch", orgId: BIRCH })],
      invitations: [],
    };
    fetchGridmasterStaffActivity.mockResolvedValue({
      schedule: {
        window: { from: "", to: "" },
        recurring: [],
        series: [],
        shifts: [],
        indicators: [],
        publishChanges: [],
        shiftRequests: [],
        profileChangeRequests: [],
        actors: {},
      },
    });
    renderView(linkedRecord({ organizations: [home, birch] }), undefined, {
      tab: "schedule",
      orgId: BIRCH,
    });

    expect(await screen.findByRole("heading", { name: "Schedule at Birch Court" })).toBeVisible();
    expect(screen.getAllByRole("grid")).toHaveLength(1);
    expect(fetchGridmasterStaffActivity).toHaveBeenCalledWith("emp-birch", expect.anything());
    expect(screen.getByText(/ at Birch Court, .* at Calm Haven$/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Organization" }));
    fireEvent.click(await screen.findByRole("option", { name: "Calm Haven" }));
    expect(await screen.findByRole("heading", { name: "Schedule at Calm Haven" })).toBeVisible();
  });

  it("offers reinstate rather than impersonation for a terminated account", async () => {
    renderView(
      linkedRecord({
        profile: {
          ...linkedRecord().profile!,
          terminatedAt: "2026-09-02T00:00:00.000Z",
          terminatedBy: GRIDMASTER,
          terminatedReason: "Fraud",
        },
      }),
    );

    expect(await screen.findByRole("button", { name: "Reinstate" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Impersonate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Terminate" })).not.toBeInTheDocument();
    expect(screen.getByText("Fraud")).toBeInTheDocument();
  });

  it("shows each organization with its access, invitations and staff record", async () => {
    const base = linkedRecord();
    const calm = base.organizations[0];
    const { go } = renderView(
      linkedRecord({
        organizations: [
          {
            ...calm,
            membership: {
              ...calm.membership!,
              adminPermissions: { canManageEmployees: true } as never,
              deptAdminIds: [3],
              onboardingCompletedAt: "2026-01-04T00:00:00.000Z",
              tooltipToursCompleted: { schedule: true },
            },
            employees: [staffRecord()],
            invitations: [
              invitationRecord({ id: "a", acceptedAt: "2026-01-03T00:00:00.000Z" }),
              invitationRecord({ id: "r", revokedAt: "2025-12-20T00:00:00.000Z" }),
              invitationRecord({ id: "e", expiresAt: "2025-06-04T00:00:00.000Z" }),
              invitationRecord({ id: "p" }),
            ],
          },
          {
            ...calm,
            org: { id: BIRCH, name: "Birch Court", slug: null },
            membership: {
              ...calm.membership!,
              id: "m-2",
              orgRole: "user",
              archivedAt: "2026-03-01T00:00:00.000Z",
              archivedBy: ADMIN,
            },
          },
        ],
      }),
    );

    const organizations = (await screen.findByRole("heading", { name: "Organizations" })).closest(
      "section",
    ) as HTMLElement;
    const card = within(organizations);
    expect(card.getByText(/^Admin since/)).toBeInTheDocument();
    expect(card.getByText(/^Access ended/)).toBeInTheDocument();
    fireEvent.click(card.getAllByRole("button", { name: "Details" })[0]);
    expect(card.getAllByText("Units").length).toBeGreaterThan(0);
    expect(card.getByText(/^Completed/)).toBeInTheDocument();
    expect(card.getByText("schedule")).toBeInTheDocument();
    fireEvent.click(card.getAllByRole("button", { name: "Open" })[0]);
    expect(go).toHaveBeenCalledWith({ page: "organization", orgId: ORG });

    const invitations = within(
      screen
        .getByRole("heading", { name: "Invitations from Calm Haven" })
        .closest("section") as HTMLElement,
    );
    for (const state of ["Accepted", "Revoked", "Expired", "Pending"]) {
      expect(invitations.getByText(state)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole("tab", { name: "Staff record" }));
    const staff = within(
      screen
        .getByRole("heading", { name: "Staff record at Calm Haven" })
        .closest("section") as HTMLElement,
    );
    for (const fact of [
      "Wings",
      "East Wing",
      "Positions",
      "Charge",
      "Skill Levels",
      "RN",
      "On leave",
      "Part-time",
      "Prefers text",
    ]) {
      expect(staff.getByText(fact)).toBeInTheDocument();
    }
    expect(staff.getByText(/^Away since/)).toBeInTheDocument();
    expect(staff.getAllByText(/by admin@example\.com/).length).toBeGreaterThan(0);
  });

  it("gives each role only its own sections and actions", async () => {
    const base = linkedRecord();
    const record = linkedRecord({
      organizations: [{ ...base.organizations[0], employees: [staffRecord()] }],
    });
    renderView(record, undefined, { role: "support" });
    expect(await screen.findByRole("button", { name: "Edit name" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Staff record",
      "Schedule",
      "Notifications",
    ]);
    for (const name of [
      "Change email",
      "Reset two-factor",
      "Deactivate",
      "Terminate",
      "Hide from clients",
      "Impersonate",
      "Add to an organization",
    ]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    cleanup();

    renderView(record, undefined, { role: "security" });
    expect(await screen.findByRole("button", { name: "Change email" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Devices",
      "History",
    ]);
    for (const name of ["Edit name", "Terminate", "Hide from clients", "Impersonate", "Open"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("shows an unlinked staff record's organization without a membership", async () => {
    const base = linkedRecord();
    renderView(
      linkedRecord({
        account: null,
        profile: null,
        organizations: [
          {
            ...base.organizations[0],
            membership: null,
            employees: [staffRecord({ userId: null, firstName: "Grace" })],
            invitations: [],
          },
        ],
      }),
      { kind: "staff", employeeId: "44444444-4444-4444-8444-444444444444" },
    );

    expect(await screen.findByText("On staff, without access to the app")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Invitations from/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Staff record" }));
    expect(screen.getAllByText("Grace Lovelace").length).toBeGreaterThan(1);
  });

  it("saves the account name through step-up", async () => {
    updateGridmasterPersonName.mockResolvedValue({ success: true });
    renderView(linkedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Edit name" }));
    const dialog = screen.getByRole("alertdialog", { name: "Edit the name on this account?" });
    fireEvent.change(within(dialog).getByLabelText("First name"), {
      target: { value: " Augusta " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save name" }));

    await waitFor(() =>
      expect(updateGridmasterPersonName).toHaveBeenCalledWith(
        USER,
        { firstName: "Augusta", lastName: "Lovelace" },
        "fresh-token",
      ),
    );
    expect(toast.success).toHaveBeenCalledWith("Name saved");
  });

  it("changes the sign-in email through step-up after the credential check", async () => {
    changeGridmasterPersonEmail.mockResolvedValue({ success: true });
    renderView(linkedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Change email" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "Change this account's sign-in email?",
    });
    fireEvent.change(within(dialog).getByLabelText("New sign-in email"), {
      target: { value: "augusta@example.com" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Change email" }));

    await waitFor(() =>
      expect(changeGridmasterPersonEmail).toHaveBeenCalledWith(
        USER,
        "augusta@example.com",
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance.mock.invocationCallOrder[0]).toBeLessThan(
      changeGridmasterPersonEmail.mock.invocationCallOrder[0],
    );
  });

  it("shows the server's reason when the email is taken", async () => {
    changeGridmasterPersonEmail.mockRejectedValue(
      new Error("Someone else already signs in with that email. Use a different one."),
    );
    renderView(linkedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Change email" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "Change this account's sign-in email?",
    });
    fireEvent.change(within(dialog).getByLabelText("New sign-in email"), {
      target: { value: "grace@example.com" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Change email" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Someone else already signs in with that email. Use a different one.",
      ),
    );
    expect(
      screen.getByRole("alertdialog", { name: "Change this account's sign-in email?" }),
    ).toBeInTheDocument();
  });

  it("changes no email when step-up is cancelled", async () => {
    stepUpRun.mockResolvedValueOnce(false);
    renderView(linkedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Change email" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "Change this account's sign-in email?",
    });
    fireEvent.change(within(dialog).getByLabelText("New sign-in email"), {
      target: { value: "augusta@example.com" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Change email" }));

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(changeGridmasterPersonEmail).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("shows the newest consent history first and the rest on request", async () => {
    const consents = Array.from({ length: 5 }, (_, index) => ({
      version: "1.2",
      consent: { essential: true, analytics: index === 0 },
      createdAt: `2026-09-2${index}T00:00:00.000Z`,
      userAgent: null,
    }));
    renderView(linkedRecord({ cookieConsents: consents }));

    expect(await screen.findAllByText(/^Cookies:/)).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "Show 2 earlier" }));
    expect(screen.getAllByText(/^Cookies:/)).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: "Show fewer" }));
    expect(screen.getAllByText(/^Cookies:/)).toHaveLength(3);
  });

  it("shows two-factor, known devices, sessions, push devices and calendar feeds", async () => {
    renderView(
      linkedRecord({
        loginLock: { locked: false, resetsAt: null },
        security: {
          twoFactor: {
            enabled: true,
            reenrollRequiredAt: null,
            factors: [
              {
                id: "f-1",
                type: "totp",
                name: "Work phone",
                status: "verified",
                createdAt: "2026-02-01T00:00:00.000Z",
                lastUsedAt: null,
              },
            ],
          },
          knownDevices: [
            {
              id: "d-1",
              platform: "ios",
              firstSeenAt: "2026-09-01T00:00:00.000Z",
              lastSeenAt: "2026-09-20T00:00:00.000Z",
            },
          ],
        },
        sessions: {
          sessions: [
            {
              id: "s-1",
              orgId: ORG,
              platform: "web",
              deviceLabel: "Macintosh",
              browser: "Chrome 151",
              appVersion: null,
              location: "Athens, GR",
              createdAt: "2026-09-25T00:00:00.000Z",
              lastActiveAt: "2026-09-26T08:00:00.000Z",
            },
          ],
          pushDevices: [
            {
              id: "p-1",
              orgId: ORG,
              platform: "android",
              lastSeenAt: null,
              disabledAt: "2026-09-10T00:00:00.000Z",
              createdAt: "2026-09-02T00:00:00.000Z",
            },
          ],
          calendarFeeds: [
            { id: "c-1", orgId: ORG, issuedAt: "2026-09-03T00:00:00.000Z", revokedAt: null },
          ],
        },
      }),
      ...onTab("devices"),
    );

    const security = (await screen.findByRole("heading", { name: "Security" })).closest(
      "section",
    ) as HTMLElement;
    expect(within(security).getByText("Work phone")).toBeInTheDocument();
    expect(within(security).getByText("Verified")).toBeInTheDocument();
    expect(within(security).getByText(/never used/)).toBeInTheDocument();
    expect(within(security).getByText(/^iOS · first seen/)).toBeInTheDocument();
    expect(within(security).getByText("Not locked.")).toBeInTheDocument();

    const sessions = screen
      .getByRole("heading", { name: "Sessions and devices" })
      .closest("section") as HTMLElement;
    expect(within(sessions).getByText("Macintosh · Chrome 151")).toBeInTheDocument();
    expect(within(sessions).getByText(/Calm Haven · Athens, GR · started/)).toBeInTheDocument();
    expect(within(sessions).getByText(/^Off since/)).toBeInTheDocument();
    expect(within(sessions).getByText(/^issued/)).toBeInTheDocument();
  });

  it("shows empty states, and no security or sessions for a staff record", async () => {
    renderView(linkedRecord(), ...onTab("devices"));
    expect(await screen.findByText("No factors enrolled")).toBeInTheDocument();
    expect(screen.getByText(/No devices remembered/)).toBeInTheDocument();
    expect(screen.getByText("No sessions")).toBeInTheDocument();
    expect(screen.getByText(/Not tracked here/)).toBeInTheDocument();
  });

  it("hides security and sessions for a staff record with no account", async () => {
    renderView(linkedRecord({ account: null, profile: null, security: null, sessions: null }), {
      kind: "staff",
      employeeId: "44444444-4444-4444-8444-444444444444",
    });
    expect(await screen.findByText(/never got an account/)).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Devices" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Notifications" })).not.toBeInTheDocument();
    expect(fetchGridmasterPersonNotifications).not.toHaveBeenCalled();
  });

  it("loads the account's notifications into their own card", async () => {
    renderView(linkedRecord(), ...onTab("notifications"));
    expect(await screen.findByRole("heading", { name: "Notifications" })).toBeInTheDocument();
    expect(await screen.findByText("No notifications")).toBeInTheDocument();
    expect(fetchGridmasterPersonNotifications).toHaveBeenCalledWith(USER);
  });

  function withSessionAndLock(locked: boolean) {
    return linkedRecord({
      loginLock: { locked, resetsAt: null },
      sessions: {
        sessions: [
          {
            id: "s-1",
            orgId: ORG,
            platform: "web",
            deviceLabel: "Macintosh",
            browser: null,
            appVersion: null,
            location: null,
            createdAt: "2026-09-25T00:00:00.000Z",
            lastActiveAt: null,
          },
        ],
        pushDevices: [],
        calendarFeeds: [],
      },
    });
  }

  it("ends one session through step-up after the credential check", async () => {
    runGridmasterPersonSecurityAction.mockResolvedValue({ success: true });
    renderView(withSessionAndLock(false), ...onTab("devices"));

    fireEvent.click(await screen.findByRole("button", { name: "End session" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "End this session?" })).getByRole("button", {
        name: "End session",
      }),
    );

    await waitFor(() =>
      expect(runGridmasterPersonSecurityAction).toHaveBeenCalledWith(
        USER,
        { action: "endSession", sessionId: "s-1" },
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance.mock.invocationCallOrder[0]).toBeLessThan(
      runGridmasterPersonSecurityAction.mock.invocationCallOrder[0],
    );
    expect(toast.success).toHaveBeenCalledWith("Session ended");
    expect(screen.queryByRole("button", { name: "Clear lock" })).not.toBeInTheDocument();
  });

  it("ends nothing when step-up is cancelled", async () => {
    stepUpRun.mockResolvedValueOnce(false);
    renderView(withSessionAndLock(false), ...onTab("devices"));

    fireEvent.click(await screen.findByRole("button", { name: "End session" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "End this session?" })).getByRole("button", {
        name: "End session",
      }),
    );

    await waitFor(() => expect(stepUpRun).toHaveBeenCalled());
    expect(runGridmasterPersonSecurityAction).not.toHaveBeenCalled();
  });

  it("offers to clear the sign-in lock only while it is locked", async () => {
    runGridmasterPersonSecurityAction.mockResolvedValue({
      success: true,
      loginLock: { locked: false, resetsAt: null },
    });
    renderView(withSessionAndLock(true));

    fireEvent.click(await screen.findByRole("button", { name: "Clear lock" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "Clear this sign-in lock?" })).getByRole(
        "button",
        {
          name: "Clear lock",
        },
      ),
    );
    await waitFor(() =>
      expect(runGridmasterPersonSecurityAction).toHaveBeenCalledWith(
        USER,
        { action: "clearLoginLock" },
        "fresh-token",
      ),
    );
    expect(toast.success).toHaveBeenCalledWith("Sign-in lock cleared");
  });

  it("resets two-factor with a reason through step-up", async () => {
    resetGridmasterPersonTwoFactor.mockResolvedValue({ success: true, factorsRemoved: 1 });
    renderView(linkedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Reset two-factor" }));
    const dialog = screen.getByRole("alertdialog", { name: "Reset this account's two-factor?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset two-factor" }));
    expect(toast.error).toHaveBeenCalledWith("Give a reason for the reset.");
    expect(resetGridmasterPersonTwoFactor).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("Reset reason"), {
      target: { value: " Lost phone, verified by call " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset two-factor" }));

    await waitFor(() =>
      expect(resetGridmasterPersonTwoFactor).toHaveBeenCalledWith(
        USER,
        "Lost phone, verified by call",
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance.mock.invocationCallOrder[0]).toBeLessThan(
      resetGridmasterPersonTwoFactor.mock.invocationCallOrder[0],
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Two-factor reset. They set it up again at their next sign-in.",
    );
  });

  it("deactivates through step-up in the person's organization (F-80)", async () => {
    updateGridmasterUserActivation.mockResolvedValue({ success: true });
    renderView(linkedRecord());

    fireEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    fireEvent.click(
      within(screen.getByRole("alertdialog", { name: "Deactivate this account?" })).getByRole(
        "button",
        {
          name: "Deactivate",
        },
      ),
    );

    await waitFor(() =>
      expect(updateGridmasterUserActivation).toHaveBeenCalledWith(
        { userId: USER, orgId: ORG, deactivate: true },
        "fresh-token",
      ),
    );
    expect(requireCredentialAssurance).toHaveBeenCalled();
  });

  describe("account and device actions (F-95)", () => {
    function confirmIn(dialogName: string | RegExp, button: string) {
      fireEvent.click(
        within(screen.getByRole("alertdialog", { name: dialogName })).getByRole("button", {
          name: button,
        }),
      );
    }

    it("terminates with the reason given, after the credential check", async () => {
      renderView(linkedRecord());

      fireEvent.click(await screen.findByRole("button", { name: "Terminate" }));
      confirmIn("Terminate this account?", "Terminate account");
      expect(toast.error).toHaveBeenCalledWith("Give a reason for the termination.");
      expect(terminateGridmasterUser).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Termination reason"), {
        target: { value: "  Fraud  " },
      });
      confirmIn("Terminate this account?", "Terminate account");

      await waitFor(() =>
        expect(terminateGridmasterUser).toHaveBeenCalledWith(USER, "Fraud", "fresh-token"),
      );
      expect(requireCredentialAssurance).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith("Account terminated");
    });

    it("warns when the account is terminated but its sessions could not be ended (F-101)", async () => {
      terminateGridmasterUser.mockResolvedValueOnce({ success: true, sessionsEnded: false });
      renderView(linkedRecord());

      fireEvent.click(await screen.findByRole("button", { name: "Terminate" }));
      fireEvent.change(screen.getByLabelText("Termination reason"), {
        target: { value: "Fraud" },
      });
      confirmIn("Terminate this account?", "Terminate account");

      await waitFor(() =>
        expect(toast.warning).toHaveBeenCalledWith(
          "Account terminated, but some devices may still be signed in. Use End all sessions to finish.",
        ),
      );
      expect(toast.success).not.toHaveBeenCalled();
    });

    it("reinstates a terminated account", async () => {
      renderView(
        linkedRecord({
          profile: { ...linkedRecord().profile!, terminatedAt: "2026-09-02T00:00:00.000Z" },
        }),
      );

      fireEvent.click(await screen.findByRole("button", { name: "Reinstate" }));
      confirmIn("Reinstate this account?", "Reinstate");

      await waitFor(() =>
        expect(reinstateGridmasterUser).toHaveBeenCalledWith(USER, "fresh-token"),
      );
    });

    it("sends a password reset to the sign-in email", async () => {
      renderView(linkedRecord());

      fireEvent.click(await screen.findByRole("button", { name: "Send password reset" }));
      confirmIn(/^Send a password reset email to /, "Send reset email");

      await waitFor(() => expect(sendGridmasterPasswordReset).toHaveBeenCalledOnce());
      expect(sendGridmasterPasswordReset.mock.calls[0][1]).toBe("fresh-token");
    });

    it.each([
      [
        "Forget",
        "Forget this device?",
        "Forget device",
        { action: "forgetDevice", deviceId: "d-1" },
      ],
      [
        "Turn off",
        "Turn off push notifications to this device?",
        "Turn off",
        { action: "disablePushDevice", deviceId: "p-1" },
      ],
      [
        "Revoke",
        "Revoke this calendar feed?",
        "Revoke",
        { action: "revokeCalendarFeed", feedId: "c-1" },
      ],
    ])("%s runs its security action through step-up", async (button, dialog, confirm, input) => {
      const record = linkedRecord();
      renderView(
        {
          ...record,
          security: {
            ...record.security!,
            knownDevices: [
              {
                id: "d-1",
                platform: "ios",
                firstSeenAt: "2026-09-01T00:00:00.000Z",
                lastSeenAt: "2026-09-20T00:00:00.000Z",
              },
            ],
          },
          sessions: {
            sessions: [],
            pushDevices: [
              {
                id: "p-1",
                orgId: ORG,
                platform: "android",
                lastSeenAt: null,
                disabledAt: null,
                createdAt: "2026-09-02T00:00:00.000Z",
              },
            ],
            calendarFeeds: [
              { id: "c-1", orgId: ORG, issuedAt: "2026-09-03T00:00:00.000Z", revokedAt: null },
            ],
          },
        },
        ...onTab("devices"),
      );

      fireEvent.click(await screen.findByRole("button", { name: button }));
      confirmIn(dialog, confirm);

      await waitFor(() =>
        expect(runGridmasterPersonSecurityAction).toHaveBeenCalledWith(USER, input, "fresh-token"),
      );
    });

    it("hides the confirmation while the step-up prompt is open", async () => {
      const { rerender } = renderView(linkedRecord(), ...onTab("devices"));

      fireEvent.click(await screen.findByRole("button", { name: "End all sessions" }));
      expect(
        screen.getByRole("alertdialog", { name: "End every session for this person?" }),
      ).toBeInTheDocument();

      stepUpState.dialog = <div role="dialog" aria-label="Confirm your identity" />;
      rerender();

      // Each card has its own step-up hook, so the stubbed prompt renders once per card.
      expect(
        screen.getAllByRole("dialog", { name: "Confirm your identity" }).length,
      ).toBeGreaterThan(0);
      expect(
        screen.queryByRole("alertdialog", { name: "End every session for this person?" }),
      ).toBeNull();

      stepUpState.dialog = null;
      rerender();
      expect(
        screen.getByRole("alertdialog", { name: "End every session for this person?" }),
      ).toBeInTheDocument();
    });
  });
});
