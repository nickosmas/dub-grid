import { useState } from "react";
import { EMPLOYMENT_STATUS_LABELS } from "@dubgrid/domain";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { getEmployeeDisplayName } from "@/lib/utils";
import type { Employee } from "@/types";
import { usePortal } from "../portal/navigation";
import { CellText, PortalTable, type TableColumn } from "../portal/PortalTable";

type StaffStatus = "active" | "inactive" | "removed";

const EMPTY_STATUS_TEXT: Record<StaffStatus, string> = {
  active: "No active staff",
  inactive: "No one is away",
  removed: "No one is archived",
};

const STATUSES: StaffStatus[] = ["active", "inactive", "removed"];

const COLUMNS: TableColumn<Employee>[] = [
  {
    id: "name",
    label: "Name",
    cell: (employee) => {
      const name = getEmployeeDisplayName(employee);
      return (
        <span className="flex items-center gap-2.5">
          <PersonAvatar person={employee} name={name} size={28} />
          <CellText title={name} detail={employee.email} />
        </span>
      );
    },
    sortBy: getEmployeeDisplayName,
  },
  { id: "phone", label: "Phone", cell: (employee) => employee.phone || "None", from: "md" },
  {
    id: "number",
    label: "Number",
    cell: (employee) => (employee.employeeNumber ? `#${employee.employeeNumber}` : "None"),
    sortBy: (employee) => employee.employeeNumber ?? null,
    from: "sm",
  },
  {
    id: "account",
    label: "Account",
    cell: (employee) => (employee.userId ? "Yes" : "No account"),
    sortBy: (employee) => (employee.userId ? 0 : 1),
  },
];

/** An organization's staff, by status. Each opens their page. */
export function EmployeesTab({
  orgId,
  staff,
}: {
  orgId: string;
  staff: Record<StaffStatus, Employee[]>;
}) {
  const { go } = usePortal();
  const [status, setStatus] = useState<StaffStatus>("active");
  return (
    <PortalTable<Employee, StaffStatus>
      label="Staff"
      one="person"
      many="people"
      columns={COLUMNS}
      rows={STATUSES.flatMap((entry) => staff[entry])}
      rowKey={(employee) => employee.id}
      onOpen={(employee) => () =>
        go({ page: "person", target: { kind: "staff", employeeId: employee.id }, orgId })
      }
      startSort={{ id: "name", direction: "asc" }}
      views={STATUSES.map((entry) => ({
        value: entry,
        label: EMPLOYMENT_STATUS_LABELS[entry],
        match: (employee) => employee.status === entry,
      }))}
      view={status}
      onView={setStatus}
      searchLabel="Name, email or phone"
      searchOf={(employee) => [getEmployeeDisplayName(employee), employee.email, employee.phone]}
      empty={EMPTY_STATUS_TEXT[status]}
    />
  );
}
