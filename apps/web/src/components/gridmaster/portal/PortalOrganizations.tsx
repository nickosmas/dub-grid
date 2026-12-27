"use client";

import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { ORGANIZATION_STATE_LABELS, plural } from "./labels";
import { usePortal } from "./navigation";
import {
  PortalCard,
  PortalEmptyRow,
  PortalHeading,
  PortalLoadingRows,
  PortalRow,
} from "./PortalCard";
import { useOwnerDashboard, usePortalOrganizations } from "./usePortalData";

/** Every organization, and the way to set up a new one. */
export default function PortalOrganizations() {
  const { can, go } = usePortal();
  const organizations = usePortalOrganizations();
  const { stats } = useOwnerDashboard();
  const all = organizations.data ?? [];
  const count = (state: string) => all.filter((org) => org.state === state).length;
  const summary = [
    `${count("active")} active`,
    count("locked") > 0 ? `${count("locked")} locked` : null,
    count("suspended") > 0 ? `${count("suspended")} suspended` : "none suspended",
    count("archived") > 0 ? `${count("archived")} archived` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title="Organizations"
        subtitle={organizations.data ? summary : undefined}
        actions={
          can("organizations.manage") ? (
            <Button
              className="dg-btn dg-btn-primary"
              onClick={() => go({ page: "new-organization" })}
            >
              New organization
            </Button>
          ) : null
        }
      />
      {organizations.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(
            organizations.error,
            "We couldn't load organizations. Refresh and try again.",
          )}
        </Banner>
      ) : null}
      <PortalCard>
        {organizations.isLoading ? (
          <PortalLoadingRows />
        ) : all.length === 0 ? (
          <PortalEmptyRow>No organizations yet.</PortalEmptyRow>
        ) : (
          all.map((org) => {
            const staff = stats.get(org.id)?.employeeCount;
            return (
              <PortalRow
                key={org.id}
                title={org.name}
                subtitle={
                  staff === undefined ? undefined : `${plural(staff, "person", "people")} on staff`
                }
                meta={ORGANIZATION_STATE_LABELS[org.state]}
                onOpen={() => go({ page: "organization", orgId: org.id })}
              />
            );
          })
        )}
      </PortalCard>
    </div>
  );
}
