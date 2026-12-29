import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { useEmployees } from "@/hooks/useEmployees";
import { createTestQueryClient } from "@/test-utils/renderWithQuery";
import { makeEmployee } from "@/__tests__/factories";
import type { Invitation } from "@/types";

const mockFetchEmployees = vi.fn();
const mockInsertEmployees = vi.fn();
const mockSaveSeniorityOrder = vi.fn();
const mockUpdateEmployee = vi.fn();
const mockRemoveEmployee = vi.fn();
const mockDeactivateEmployee = vi.fn();
const mockActivateEmployee = vi.fn();
const mockChangeEmployeeStatuses = vi.fn();
const mockCreateOrganizationInvitation = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();
const runStepUp = vi.fn();

vi.mock("@/features/employees/client", () => {
  class MockEmployeeProfileConflictError extends Error {
    constructor(public readonly latestEmployee: unknown) {
      super("Someone else just changed their details. Refresh and try again.");
      this.name = "EmployeeProfileConflictError";
    }
  }
  class MockEmployeeStatusConflictError extends Error {
    constructor(public readonly latestEmployee: unknown) {
      super("Someone else just changed their status. Refresh and try again.");
      this.name = "EmployeeStatusConflictError";
    }
  }
  class MockFocusAreaShiftsCancelledError extends Error {}
  return {
    FocusAreaShiftsCancelledError: MockFocusAreaShiftsCancelledError,
    activateEmployee: (...args: unknown[]) => mockActivateEmployee(...args),
    changeEmployeeStatuses: (...args: unknown[]) => mockChangeEmployeeStatuses(...args),
    deactivateEmployee: (...args: unknown[]) => mockDeactivateEmployee(...args),
    EmployeeProfileConflictError: MockEmployeeProfileConflictError,
    EmployeeStatusConflictError: MockEmployeeStatusConflictError,
    fetchEmployees: (...args: unknown[]) => mockFetchEmployees(...args),
    insertEmployees: (...args: unknown[]) => mockInsertEmployees(...args),
    saveSeniorityOrder: (...args: unknown[]) => mockSaveSeniorityOrder(...args),
    removeEmployee: (...args: unknown[]) => mockRemoveEmployee(...args),
    updateEmployee: (...args: unknown[]) => mockUpdateEmployee(...args),
  };
});

vi.mock("@/features/organization/client", () => ({
  createOrganizationInvitation: (...args: unknown[]) => mockCreateOrganizationInvitation(...args),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
    info: (...args: unknown[]) => mockToastInfo(...args),
  },
}));

vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

vi.mock("@/hooks/useOrgRealtimeInvalidation", () => ({
  useOrgRealtimeInvalidation: vi.fn(),
}));

const EMPLOYEE = makeEmployee({ id: "emp-1", email: "old@example.com", version: 3 });

const OLD_INVITATION: Invitation = {
  id: "inv-1",
  orgId: "org-1",
  invitedBy: null,
  email: "old@example.com",
  roleToAssign: "admin",
  expiresAt: "2099-01-01T00:00:00.000Z",
  acceptedAt: null,
  revokedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  employeeId: "emp-1",
  firstName: "Test",
  lastName: "Employee",
  phone: null,
  departmentIds: [10],
  deptAdminIds: [11],
};

function renderReady(options: Parameters<typeof useEmployees>[1] = {}) {
  // A fresh QueryWrapper-style component recreates its QueryClient on every
  // re-render (no memoization), which wipes useQuery's cache mid-test the
  // instant a handler under test calls setState. Build the client once and
  // hand it to a stable wrapper instead.
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useEmployees("org-1", options), { wrapper });
  return waitFor(() => expect(result.current.employees.length).toBeGreaterThan(0)).then(
    () => result,
  );
}

describe("useEmployees — handleSaveEmployeeWithReinvite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchEmployees.mockResolvedValue([EMPLOYEE]);
    mockUpdateEmployee.mockImplementation(async (employee) => ({
      ...employee,
      version: employee.version + 1,
    }));
    runStepUp.mockImplementation(async (action: (token: string) => Promise<unknown>) => {
      await action("step-up-token");
      return true;
    });
    mockCreateOrganizationInvitation.mockResolvedValue({
      invitationId: "inv-2",
      token: "fresh-token",
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => "",
        json: async () => ({ success: true }),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("says the list never loaded, and loads it on retry (F-348)", async () => {
    mockFetchEmployees.mockRejectedValueOnce(new Error("offline"));
    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useEmployees("org-1"), { wrapper });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    act(() => result.current.retryLoad());

    await waitFor(() => expect(result.current.employees).toHaveLength(1));
    expect(result.current.loadFailed).toBe(false);
  });

  it("saves the identity change, then creates and sends a new invitation reusing the old role/departments", async () => {
    const result = await renderReady();
    const updated = { ...EMPLOYEE, email: "new@example.com" };
    let saved = false;

    await act(async () => {
      saved = await result.current.handleSaveEmployeeAndInvite(
        updated,
        { kind: "reinvite", replacing: OLD_INVITATION },
        runStepUp,
      );
    });

    expect(saved).toBe(true);
    expect(mockUpdateEmployee).toHaveBeenCalledWith(updated, "org-1", updated.version, undefined);
    expect(mockCreateOrganizationInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "new@example.com",
        role: "admin",
        orgId: "org-1",
        employeeId: "emp-1",
        departmentIds: [10],
        deptAdminIds: [11],
      }),
      "step-up-token",
    );
    expect(mockToastSuccess).toHaveBeenCalledWith(expect.stringContaining("new@example.com"));
    expect(result.current.employees.find((e) => e.id === "emp-1")?.email).toBe("new@example.com");
  });

  it("invites someone not yet invited with the role and permissions chosen", async () => {
    const result = await renderReady();
    const updated = { ...EMPLOYEE, email: "new@example.com" };
    let saved = false;

    await act(async () => {
      saved = await result.current.handleSaveEmployeeAndInvite(
        updated,
        { kind: "invite", role: "admin", adminPermissions: { canEditShifts: true } as never },
        runStepUp,
      );
    });

    expect(saved).toBe(true);
    expect(mockCreateOrganizationInvitation).toHaveBeenCalledWith(
      {
        email: "new@example.com",
        orgId: "org-1",
        employeeId: "emp-1",
        role: "admin",
        adminPermissions: { canEditShifts: true },
      },
      "step-up-token",
    );
    expect(mockToastSuccess).toHaveBeenCalledWith(
      "Employee saved. An invitation was sent to new@example.com.",
    );
  });

  it("keeps the saved employee and sends nothing when step-up is cancelled", async () => {
    runStepUp.mockResolvedValueOnce(false);
    const result = await renderReady();
    const updated = { ...EMPLOYEE, email: "new@example.com" };
    let saved = false;

    await act(async () => {
      saved = await result.current.handleSaveEmployeeAndInvite(
        updated,
        { kind: "reinvite", replacing: OLD_INVITATION },
        runStepUp,
      );
    });

    expect(saved).toBe(true);
    expect(mockCreateOrganizationInvitation).not.toHaveBeenCalled();
    expect(mockToastSuccess).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
    expect(mockToastInfo).toHaveBeenCalledTimes(1);
    expect(mockToastInfo).toHaveBeenCalledWith("Employee saved. No invitation was sent.");
  });

  it("shows a distinct error but keeps the saved employee when the identity save succeeds but sending the new invite fails", async () => {
    // The create call sends the email itself now, so a failed send rejects it.
    mockCreateOrganizationInvitation.mockRejectedValueOnce(
      new Error("Couldn't send the invitation email, so the invitation wasn't created."),
    );
    const result = await renderReady();
    const updated = { ...EMPLOYEE, email: "new@example.com" };
    let saved = false;

    await act(async () => {
      saved = await result.current.handleSaveEmployeeAndInvite(
        updated,
        { kind: "reinvite", replacing: OLD_INVITATION },
        runStepUp,
      );
    });

    expect(saved).toBe(true);
    expect(mockUpdateEmployee).toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith(
      "Employee saved, but we couldn't send the invitation. Use Invite to try again.",
    );
    expect(mockToastSuccess).not.toHaveBeenCalled();
    // The identity save already succeeded — must not roll back just because
    // the follow-up invite send failed.
    expect(result.current.employees.find((e) => e.id === "emp-1")?.email).toBe("new@example.com");
  });

  it("rolls back and never attempts the new invitation when the identity save itself fails", async () => {
    mockUpdateEmployee.mockRejectedValueOnce(new Error("db unavailable"));
    const result = await renderReady();
    const updated = { ...EMPLOYEE, email: "new@example.com" };
    let saved = true;

    await act(async () => {
      saved = await result.current.handleSaveEmployeeAndInvite(
        updated,
        { kind: "reinvite", replacing: OLD_INVITATION },
        runStepUp,
      );
    });

    expect(saved).toBe(false);
    expect(mockCreateOrganizationInvitation).not.toHaveBeenCalled();
    expect(mockToastError).toHaveBeenCalledWith("db unavailable");
    expect(result.current.employees.find((e) => e.id === "emp-1")?.email).toBe("old@example.com");
  });
});

// Regression coverage for a real bug found while testing the reinvite flow
// above: every one of these handlers captured its pre-update snapshot via
// `let prevAll; setAllLocal(prev => { prevAll = prev; ... })`, reading
// `prevAll` again immediately afterward. That updater isn't guaranteed to
// run before the next line executes, so on failure `setAllLocal(prevAll)`
// could apply the *initial* `[]` value instead of the real snapshot,
// silently wiping the whole list. Fixed by reading the snapshot from
// `allEmployeesRef.current` (a ref, always synchronously current) instead.
describe("useEmployees — rollback keeps the full list on failure (not just the reverted row)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchEmployees.mockResolvedValue([EMPLOYEE]);
  });

  it("handleSaveEmployee asks through the caller's options and stays quiet when the question is closed (51i)", async () => {
    const { FocusAreaShiftsCancelledError } = await import("@/features/employees/client");
    mockUpdateEmployee.mockRejectedValueOnce(new FocusAreaShiftsCancelledError());
    const saveOptions = { askFocusAreaShifts: vi.fn() };
    const result = await renderReady({ saveOptionsFor: () => saveOptions });

    let saved = true;
    await act(async () => {
      saved = await result.current.handleSaveEmployee({ ...EMPLOYEE, focusAreaIds: [] });
    });

    expect(mockUpdateEmployee).toHaveBeenCalledWith(
      expect.objectContaining({ id: "emp-1", focusAreaIds: [] }),
      "org-1",
      3,
      saveOptions,
    );
    expect(saved).toBe(false);
    expect(mockToastError).not.toHaveBeenCalled();
    expect(result.current.employees).toEqual([EMPLOYEE]);
  });

  it("handleSaveEmployee restores the pre-edit list on failure", async () => {
    mockUpdateEmployee.mockRejectedValueOnce(new Error("db unavailable"));
    const result = await renderReady();

    let saved = true;
    await act(async () => {
      saved = await result.current.handleSaveEmployee({
        ...EMPLOYEE,
        email: "new@example.com",
      });
    });

    expect(saved).toBe(false);
    expect(result.current.employees).toEqual([EMPLOYEE]);
  });

  it("handleRemoveEmployee restores the pre-removal list on failure", async () => {
    mockRemoveEmployee.mockRejectedValueOnce(new Error("db unavailable"));
    const result = await renderReady();

    await act(async () => {
      await result.current.handleRemoveEmployee("emp-1");
    });

    expect(result.current.employees).toEqual([EMPLOYEE]);
  });

  it("handleDeactivateEmployee restores the pre-change list on failure", async () => {
    mockDeactivateEmployee.mockRejectedValueOnce(new Error("db unavailable"));
    const result = await renderReady();

    await act(async () => {
      await result.current.handleDeactivateEmployee("emp-1");
    });

    expect(result.current.employees).toEqual([EMPLOYEE]);
  });

  it.each([
    ["handleRemoveEmployee", mockRemoveEmployee],
    ["handleDeactivateEmployee", mockDeactivateEmployee],
  ] as const)("%s undoes its change and hands a step-up refusal back", async (name, mock) => {
    const refusal = Object.assign(new Error("Confirm your identity."), {
      status: 403,
      code: "STEP_UP_REQUIRED",
      method: "password",
    });
    mock.mockRejectedValueOnce(refusal);
    const result = await renderReady();

    await act(async () => {
      await expect(result.current[name]("emp-1", "Left")).rejects.toBe(refusal);
    });

    expect(result.current.employees).toEqual([EMPLOYEE]);
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("handleDeactivateEmployee sends the assured token", async () => {
    mockDeactivateEmployee.mockResolvedValueOnce({ ...EMPLOYEE, status: "inactive", version: 4 });
    const result = await renderReady();

    await act(async () => {
      await result.current.handleDeactivateEmployee("emp-1", "Left", "assured-token");
    });

    expect(mockDeactivateEmployee).toHaveBeenCalledWith(
      "emp-1",
      "Left",
      "org-1",
      3,
      "assured-token",
    );
  });

  it("handleRemoveEmployee sends the assured token", async () => {
    mockRemoveEmployee.mockResolvedValueOnce({ ...EMPLOYEE, status: "removed", version: 4 });
    const result = await renderReady();

    await act(async () => {
      await result.current.handleRemoveEmployee("emp-1", "Left", "assured-token");
    });

    expect(mockRemoveEmployee).toHaveBeenCalledWith("emp-1", "org-1", 3, "Left", "assured-token");
  });

  it("handleActivateEmployee restores the pre-change list on failure", async () => {
    mockActivateEmployee.mockRejectedValueOnce(new Error("db unavailable"));
    const result = await renderReady();

    await act(async () => {
      await result.current.handleActivateEmployee("emp-1");
    });

    expect(result.current.employees).toEqual([EMPLOYEE]);
  });
});

describe("useEmployees - handleBulkStatusChange (51h)", () => {
  const ONE = makeEmployee({ id: "emp-1", version: 3 });
  const TWO = makeEmployee({ id: "emp-2", version: 5 });

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchEmployees.mockResolvedValue([ONE, TWO]);
  });

  it("sends each person's version once and applies saved and latest rows without a toast", async () => {
    mockChangeEmployeeStatuses.mockResolvedValue([
      { empId: "emp-1", ok: true, employee: { ...ONE, status: "inactive", version: 4 } },
      {
        empId: "emp-2",
        ok: false,
        code: "EMPLOYEE_STATUS_CONFLICT",
        employee: { ...TWO, status: "removed", version: 6 },
      },
    ]);
    const result = await renderReady();

    let outcomes: unknown;
    await act(async () => {
      outcomes = await result.current.handleBulkStatusChange(
        "markAway",
        ["emp-1", "emp-2", "missing"],
        { note: "Unit closed" },
        "token",
      );
    });

    expect(mockChangeEmployeeStatuses).toHaveBeenCalledWith(
      {
        orgId: "org-1",
        action: "markAway",
        people: [
          { empId: "emp-1", expectedVersion: 3 },
          { empId: "emp-2", expectedVersion: 5 },
        ],
        note: "Unit closed",
      },
      "token",
    );
    expect(outcomes).toHaveLength(2);
    expect(result.current.inactiveEmployees.map((e) => e.id)).toEqual(["emp-1"]);
    expect(result.current.removedEmployees.map((e) => e.id)).toEqual(["emp-2"]);
    expect(mockToastSuccess).not.toHaveBeenCalled();
    expect(mockToastError).not.toHaveBeenCalled();
  });

  it("rethrows a refusal of the whole request for the caller", async () => {
    mockChangeEmployeeStatuses.mockRejectedValue(
      Object.assign(new Error("step up"), { status: 401, code: "STEP_UP_REQUIRED" }),
    );
    const result = await renderReady();
    await expect(
      act(() => result.current.handleBulkStatusChange("archive", ["emp-1"])),
    ).rejects.toThrow("step up");
  });
});

describe("useEmployees — bulk saves", () => {
  const people = [
    makeEmployee({ id: "a", firstName: "Ana", seniority: 1, version: 2 }),
    makeEmployee({ id: "b", firstName: "Ben", seniority: 2, version: 5 }),
    makeEmployee({ id: "c", firstName: "Cal", seniority: 3, version: 1 }),
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchEmployees.mockResolvedValue(people);
  });

  it("saves a reorder in one call with only the people who moved, and one toast", async () => {
    const result = await renderReady();
    mockSaveSeniorityOrder.mockImplementation(async (_orgId, moves) =>
      moves.map((move: { id: string; seniority: number; version: number }) => ({
        ...people.find((person) => person.id === move.id),
        seniority: move.seniority,
        version: move.version + 1,
      })),
    );

    let saved = false;
    await act(async () => {
      saved = await result.current.handleSaveSeniorityOrder([people[1], people[0], people[2]]);
    });

    expect(saved).toBe(true);
    expect(mockSaveSeniorityOrder).toHaveBeenCalledTimes(1);
    expect(mockSaveSeniorityOrder).toHaveBeenCalledWith("org-1", [
      { id: "b", seniority: 1, version: 5 },
      { id: "a", seniority: 2, version: 2 },
    ]);
    expect(mockToastSuccess).toHaveBeenCalledTimes(1);
    expect(result.current.employees.find((person) => person.id === "b")?.seniority).toBe(1);
  });

  it("puts the whole order back with one error when the save is refused", async () => {
    const result = await renderReady();
    mockSaveSeniorityOrder.mockRejectedValue(
      new Error("Someone else just changed the order. Refresh and try again."),
    );

    let saved = true;
    await act(async () => {
      saved = await result.current.handleSaveSeniorityOrder([people[2], people[1], people[0]]);
    });

    expect(saved).toBe(false);
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(result.current.employees.map((person) => [person.id, person.seniority])).toEqual([
      ["a", 1],
      ["b", 2],
      ["c", 3],
    ]);
  });

  it("adds several people in one call and reports the ones it couldn't add once", async () => {
    const result = await renderReady();
    const added = makeEmployee({ id: "d", firstName: "Dee", seniority: 4 });
    mockInsertEmployees.mockResolvedValue({
      employees: [added],
      failed: [{ index: 1, error: "That email is already in use." }],
    });

    let returned: unknown;
    await act(async () => {
      returned = await result.current.handleAddEmployee([
        { ...added, firstName: "Dee" },
        { ...added, firstName: "Eve" },
      ]);
    });

    expect(mockInsertEmployees).toHaveBeenCalledTimes(1);
    expect(returned).toEqual([added]);
    expect(mockToastError).toHaveBeenCalledWith(
      "Added 1 of 2 employees. That email is already in use.",
    );
    expect(mockToastSuccess).not.toHaveBeenCalled();
  });

  it("keeps the form open when nobody could be added", async () => {
    const result = await renderReady();
    mockInsertEmployees.mockResolvedValue({
      employees: [],
      failed: [{ index: 0, error: "That email is already in use." }],
    });

    let returned: unknown = "unset";
    await act(async () => {
      returned = await result.current.handleAddEmployee([people[0]]);
    });

    expect(returned).toBeUndefined();
    expect(mockToastError).toHaveBeenCalledWith("That email is already in use.");
  });
});
