import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StaffReorderListRow, StaffTableRow } from "@/components/staff/StaffTableRow";
import type { Employee, Invitation } from "@/types";
import { describeFirstDay } from "@dubgrid/domain";
import { formatDateKey } from "@/lib/utils";

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
vi.mock("@/components/AuthProvider", () => ({
  useAuth: () => ({ user: auth.user }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

function makeEmployee(overrides: Partial<Employee>): Employee {
  return {
    id: "emp-1",
    firstName: "Alice",
    lastName: "Smith",
    employmentType: "full_time",
    status: "active",
    statusChangedAt: null,
    statusNote: "",
    certificationId: null,
    roleIds: [],
    seniority: 1,
    focusAreaIds: [],
    phone: "",
    email: "",
    contactNotes: "",
    userId: null,
    departmentIds: [],
    deptAdminIds: [],
    version: 0,
    ...overrides,
  };
}

describe("StaffReorderListRow", () => {
  it("shows position-based numbers for a pending reordered list", () => {
    const first = makeEmployee({
      id: "emp-1",
      firstName: "Alice",
      lastName: "Smith",
      seniority: 2,
    });
    const second = makeEmployee({
      id: "emp-2",
      firstName: "Bob",
      lastName: "Jones",
      seniority: 1,
    });

    const commonProps = {
      isExpanded: false,
      isReordering: true,
      isDragging: false,
      canManageEmployees: true,
      canViewEmployeeDetails: true,
      showStatus: false,
      canNavigateToDetailsPage: true,
      isSelected: false,
      focusAreas: [],
      certifications: [],
      roles: [],
      pendingInviteByEmployeeId: new Map(),
      onToggleSelect: vi.fn(),
      onRowClick: vi.fn(),
    };

    const { container } = render(
      <>
        <StaffReorderListRow {...commonProps} emp={first} globalIndex={0} />
        <StaffReorderListRow {...commonProps} emp={second} globalIndex={1} />
      </>,
    );

    const ranks = Array.from(container.querySelectorAll(".dg-staff-directory-cell--rank span")).map(
      (node) => node.textContent,
    );

    expect(ranks).toEqual(["1", "2"]);
  });

  it("hands row movement to CSS through its offset property so it can animate", () => {
    const employee = makeEmployee({
      id: "emp-1",
      firstName: "Alice",
      lastName: "Smith",
      seniority: 1,
    });

    const { container } = render(
      <StaffReorderListRow
        emp={employee}
        globalIndex={0}
        isExpanded={false}
        isReordering
        isDragging={false}
        canManageEmployees
        canViewEmployeeDetails
        showStatus={false}
        canNavigateToDetailsPage
        isSelected={false}
        focusAreas={[]}
        certifications={[]}
        roles={[]}
        pendingInviteByEmployeeId={new Map()}
        onToggleSelect={vi.fn()}
        onRowClick={vi.fn()}
        dragOffsetY={56}
      />,
    );

    const row = container.querySelector(".dg-staff-directory-row") as HTMLElement;

    expect(row.style.getPropertyValue("--dg-staff-reorder-offset")).toBe("56px");
    expect(row.dataset.moving).toBeUndefined();
  });
});

describe("StaffTableRow column gating", () => {
  function renderRow(
    canViewEmployeeDetails: boolean,
    showStatus = true,
    status: Partial<Employee> = { status: "active" },
  ) {
    return render(
      <table>
        <tbody>
          <StaffTableRow
            emp={makeEmployee({
              id: "emp-1",
              firstName: "Alice",
              lastName: "Smith",
              ...status,
              email: "alice@example.com",
              employmentType: "full_time",
              employeeNumber: 1001,
            })}
            globalIndex={0}
            isExpanded={false}
            isReordering={false}
            isDragging={false}
            canManageEmployees={false}
            canViewEmployeeDetails={canViewEmployeeDetails}
            showStatus={showStatus}
            canNavigateToDetailsPage={false}
            isSelected={false}
            focusAreas={[]}
            certifications={[]}
            roles={[]}
            pendingInviteByEmployeeId={new Map()}
            onToggleSelect={vi.fn()}
            onRowClick={vi.fn()}
          />
        </tbody>
      </table>,
    );
  }

  it("says (You) after the viewer's own name, as text and not a badge", () => {
    const row = (userId: string) =>
      render(
        <table>
          <tbody>
            <StaffTableRow
              emp={makeEmployee({
                id: `emp-${userId}`,
                firstName: "Alice",
                lastName: "Smith",
                userId,
              })}
              globalIndex={0}
              isExpanded={false}
              isReordering={false}
              isDragging={false}
              canManageEmployees={false}
              canViewEmployeeDetails={false}
              showStatus={false}
              canNavigateToDetailsPage={false}
              isSelected={false}
              focusAreas={[]}
              certifications={[]}
              roles={[]}
              pendingInviteByEmployeeId={new Map()}
              onToggleSelect={vi.fn()}
              onRowClick={vi.fn()}
            />
          </tbody>
        </table>,
      );
    auth.user = { id: "viewer" };
    const own = row("viewer");
    expect(own.getByText("(You)")).toBeInTheDocument();
    expect(own.queryByText("You", { exact: true })).toBeNull();
    own.unmount();
    expect(row("teammate").queryByText("(You)")).toBeNull();
    auth.user = null;
  });

  it("hides HR/admin columns when canViewEmployeeDetails is false", () => {
    const { container, queryByText } = renderRow(false);

    expect(container.querySelector(".dg-staff-directory-cell--rank")).toBeNull();
    expect(queryByText("Full-time")).toBeNull();
    expect(queryByText("Active")).toBeNull();
    expect(queryByText("Not invited")).toBeNull();
  });

  it("shows HR/admin columns when canViewEmployeeDetails is true", () => {
    const { getByText, queryByText } = renderRow(true);

    expect(queryByText("Full-time")).not.toBeNull();
    expect(queryByText("Not invited")).not.toBeNull();
    expect(getByText("#1001").parentElement?.className).toContain(
      "text-[var(--dg-color-text-primary)]",
    );
    expect(getByText("alice@example.com").className).toContain("text-[var(--dg-color-text-muted)]");
    expect(getByText("Full-time").className).toContain("text-[var(--dg-color-text-primary)]");
  });

  it("names an Away person's return date under their name", () => {
    const { getByText } = renderRow(true, true, { status: "inactive", awayUntil: "2027-01-04" });

    expect(getByText("Away until Jan 4")).toBeInTheDocument();
  });

  it("names a suspension's end under their name (51g3)", () => {
    const { getByText } = renderRow(true, true, {
      status: "active",
      suspendedAt: "2026-10-26T12:00:00Z",
      suspendedUntil: "2026-11-20",
    });

    expect(getByText("Suspended until Nov 20")).toBeInTheDocument();
  });

  it("says when a new hire starts, until their first day (51g4)", () => {
    const ahead = new Date();
    ahead.setDate(ahead.getDate() + 30);
    const firstDay = formatDateKey(ahead);
    const { getByText, getByRole, unmount } = renderRow(true, true, {
      status: "active",
      firstDay,
    });

    expect(getByText(describeFirstDay(firstDay))).toBeInTheDocument();
    expect(getByRole("img", { name: describeFirstDay(firstDay) })).toHaveAttribute(
      "data-status-mark",
      "planned",
    );
    unmount();

    const { queryByText, container } = renderRow(true, true, {
      status: "active",
      firstDay: "2020-01-06",
    });
    expect(queryByText(/^Starts/)).toBeNull();
    expect(container.querySelector("[data-status-mark]")).toBeNull();
  });

  it("draws the status icon right after the name, and none while Active", () => {
    for (const [state, name, kind] of [
      [
        { status: "active", suspendedAt: "2026-10-26T12:00:00Z" },
        "Suspended. They can't sign in to see their shifts.",
        "suspended",
      ],
      [{ status: "inactive", awayUntil: "2027-01-04" }, "Away until Mon, Jan 4", "away"],
      [
        {
          status: "active",
          plannedStatus: "away",
          plannedFrom: "2026-11-10",
          plannedUntil: "2027-01-04",
        },
        "Away from Nov 10, back Jan 4",
        "planned",
      ],
      [
        { status: "active", plannedStatus: "removed", plannedFrom: "2026-11-09" },
        "Leaving Nov 8",
        "planned",
      ],
      [
        {
          status: "active",
          plannedStatus: "suspended",
          plannedFrom: "2026-11-10",
          plannedUntil: "2026-11-20",
        },
        "Suspended from Nov 10, until Nov 20",
        "planned",
      ],
      [{ status: "removed" }, "Offboarded", "archived"],
    ] as const) {
      const { getByRole, unmount } = renderRow(true, true, state);
      expect(getByRole("img", { name })).toHaveAttribute("data-status-mark", kind);
      unmount();
    }
    const { container } = renderRow(true);
    expect(container.querySelector("[data-status-mark]")).toBeNull();
  });

  it("keeps the status icon from people who can't see staff details", () => {
    const { container } = renderRow(false, true, { status: "inactive" });
    expect(container.querySelector("[data-status-mark]")).toBeNull();
  });

  it("names a status only where the list mixes them, or where it has a date", () => {
    const offboarded = renderRow(true, false, { status: "removed" });
    expect(offboarded.queryByText("Offboarded")).toBeNull();
    offboarded.unmount();

    const mixed = renderRow(true, true, { status: "removed" });
    expect(mixed.getByText("Offboarded")).toBeInTheDocument();
    mixed.unmount();

    const dated = renderRow(true, false, { status: "inactive", awayUntil: "2027-01-04" });
    expect(dated.getByText("Away until Jan 4")).toBeInTheDocument();
  });

  it("does not render invitation-dependent account or access states before lookup settles", () => {
    const { queryByText } = render(
      <table>
        <tbody>
          <StaffTableRow
            emp={makeEmployee({ id: "pending", email: "pending@example.com", userId: null })}
            globalIndex={0}
            isExpanded={false}
            isReordering={false}
            isDragging={false}
            canManageEmployees={false}
            canViewEmployeeDetails
            showStatus={false}
            canNavigateToDetailsPage={false}
            isSelected={false}
            focusAreas={[]}
            certifications={[]}
            roles={[]}
            invitationStateReady={false}
            pendingInviteByEmployeeId={new Map()}
            onToggleSelect={vi.fn()}
            onRowClick={vi.fn()}
          />
        </tbody>
      </table>,
    );

    expect(queryByText(/^(Joined|Invited|Not invited|No email)/)).toBeNull();
  });

  it("names every schedule area, breaking only between names", () => {
    const { container } = render(
      <table>
        <tbody>
          <StaffTableRow
            emp={makeEmployee({
              id: "emp-1",
              firstName: "Alice",
              lastName: "Smith",
              status: "active",
              email: "alice@example.com",
              focusAreaIds: [1, 2, 3],
            })}
            globalIndex={0}
            isExpanded={false}
            isReordering={false}
            isDragging={false}
            canManageEmployees={false}
            canViewEmployeeDetails
            showStatus
            canNavigateToDetailsPage={false}
            isSelected={false}
            focusAreas={[
              {
                id: 1,
                orgId: "org-1",
                departmentId: 1,
                name: "Skilled Nursing",
                sortOrder: 0,
              },
              {
                id: 2,
                orgId: "org-1",
                departmentId: 1,
                name: "Memory Care",
                sortOrder: 1,
              },
              {
                id: 3,
                orgId: "org-1",
                departmentId: 1,
                name: "Rehabilitation",
                sortOrder: 2,
              },
            ]}
            certifications={[]}
            roles={[]}
            pendingInviteByEmployeeId={new Map()}
            onToggleSelect={vi.fn()}
            onRowClick={vi.fn()}
          />
        </tbody>
      </table>,
    );

    const cell = container.querySelectorAll("td")[3];
    expect(cell.textContent).toBe("Skilled\u00a0Nursing, Memory\u00a0Care, Rehabilitation");
    expect(cell.className).toContain("whitespace-normal");
  });

  it("says where someone's account stands in place of a role they don't have", () => {
    function renderAccountState({
      employee,
      pending = false,
    }: {
      employee: Employee;
      pending?: boolean;
    }) {
      const pendingInvites = pending
        ? new Map([[employee.id, {} as Invitation]])
        : new Map<string, Invitation>();

      return render(
        <table>
          <tbody>
            <StaffTableRow
              emp={employee}
              globalIndex={0}
              isExpanded={false}
              isReordering={false}
              isDragging={false}
              canManageEmployees={false}
              canViewEmployeeDetails
              showStatus={false}
              canNavigateToDetailsPage={false}
              isSelected={false}
              focusAreas={[]}
              certifications={[]}
              roles={[]}
              pendingInviteByEmployeeId={pendingInvites}
              onToggleSelect={vi.fn()}
              onRowClick={vi.fn()}
            />
          </tbody>
        </table>,
      );
    }

    for (const [employee, pending, state] of [
      [makeEmployee({ id: "a", userId: "user-1", email: "a@example.com" }), false, "Joined"],
      [makeEmployee({ id: "b", email: "b@example.com" }), true, "Invited"],
      [makeEmployee({ id: "c", email: "c@example.com" }), false, "Not invited"],
      [makeEmployee({ id: "d", email: "" }), false, "No email"],
    ] as const) {
      const { getByText, unmount } = renderAccountState({ employee, pending });
      expect(getByText(state)).toBeInTheDocument();
      unmount();
    }
  });
});

describe("StaffReorderListRow date joined", () => {
  // Noon UTC, so the local calendar day is the same in every test zone.
  const JOINED = "2026-03-05T12:00:00.000Z";
  const ADDED = "2026-01-09T12:00:00.000Z";

  function dateCell(employee: Employee) {
    const { container } = render(
      <StaffReorderListRow
        emp={employee}
        globalIndex={0}
        isExpanded={false}
        isReordering={false}
        isDragging={false}
        canManageEmployees
        canViewEmployeeDetails
        showStatus={false}
        canNavigateToDetailsPage
        isSelected={false}
        focusAreas={[]}
        certifications={[]}
        roles={[]}
        pendingInviteByEmployeeId={new Map()}
        onToggleSelect={vi.fn()}
        onRowClick={vi.fn()}
      />,
    );
    return container.querySelector(".dg-staff-directory-cell--access")?.textContent;
  }

  function shortDate(iso: string) {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  it("shows when the person accepted, not when their record was added", () => {
    const cell = dateCell(makeEmployee({ userId: "user-1", createdAt: ADDED, joinedAt: JOINED }));

    expect(cell).toContain(`Joined ${shortDate(JOINED)}`);
    expect(cell).not.toContain(shortDate(ADDED));
  });

  it("shows no date for someone who has not joined", () => {
    expect(dateCell(makeEmployee({ userId: null, createdAt: ADDED, joinedAt: null }))).toBe(
      "No email",
    );
  });
});
