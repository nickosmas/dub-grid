import { useState } from "react";
import { EMPLOYMENT_STATUS_LABELS } from "@dubgrid/domain";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SpanTabs } from "@/components/ui/span-tabs";
import { getEmployeeDisplayName } from "@/lib/utils";
import type { Employee } from "@/types";
import { usePortal } from "../portal/navigation";
import { PortalCard, PortalEmptyRow, PortalRow } from "../portal/PortalCard";

type StaffStatus = "active" | "inactive" | "removed";

const EMPTY_STATUS_TEXT: Record<StaffStatus, string> = {
  active: "No active staff.",
  inactive: "No one is away.",
  removed: "No one is archived.",
};

/** An organization's staff, by status. Each opens their page. */
export function EmployeesTab({
  active,
  inactive,
  removed,
}: {
  active: Employee[];
  inactive: Employee[];
  removed: Employee[];
}) {
  const { go } = usePortal();
  const [showStatus, setShowStatus] = useState<StaffStatus>("active");
  const list = { active, inactive, removed }[showStatus];

  return (
    <div className="flex flex-col gap-3">
      <SpanTabs<StaffStatus>
        aria-label="Staff status"
        className="self-start"
        value={showStatus}
        onChange={setShowStatus}
        items={[
          { value: "active", label: "Active", count: active.length },
          { value: "inactive", label: EMPLOYMENT_STATUS_LABELS.inactive, count: inactive.length },
          { value: "removed", label: EMPLOYMENT_STATUS_LABELS.removed, count: removed.length },
        ]}
      />
      <PortalCard>
        {list.length === 0 ? (
          <PortalEmptyRow>{EMPTY_STATUS_TEXT[showStatus]}</PortalEmptyRow>
        ) : (
          list.map((employee) => {
            const name = getEmployeeDisplayName(employee);
            return (
              <PortalRow
                key={employee.id}
                avatar={<PersonAvatar person={employee} name={name} size={36} />}
                title={name}
                subtitle={[employee.email, employee.phone].filter(Boolean).join(" · ") || undefined}
                meta={employee.userId ? `#${employee.employeeNumber}` : "No account"}
                onOpen={() =>
                  go({ page: "person", target: { kind: "staff", employeeId: employee.id } })
                }
              />
            );
          })
        )}
      </PortalCard>
    </div>
  );
}
