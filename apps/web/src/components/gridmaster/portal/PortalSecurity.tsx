"use client";

import AuditLogView from "@/components/gridmaster/AuditLogView";
import GridmasterComplianceView from "@/components/gridmaster/GridmasterComplianceView";
import GridmasterSecurityView from "@/components/gridmaster/GridmasterSecurityView";
import ImpersonationHistory from "@/components/gridmaster/ImpersonationHistory";
import { usePortal, type PortalPlace } from "./navigation";
import { OrganizationPicker } from "./OrganizationPicker";
import { PortalHeading } from "./PortalCard";

type SecurityPlace = Extract<
  PortalPlace,
  { page: "activity" | "sessions" | "access" | "compliance" }
>;

const TITLES: Record<Exclude<SecurityPlace["page"], "compliance">, string> = {
  activity: "Activity log",
  sessions: "Sessions",
  access: "Support access",
};

export default function PortalSecurity({ place }: { place: SecurityPlace }) {
  const { go, can, switchTo } = usePortal();
  if (place.page === "compliance") {
    return (
      <GridmasterComplianceView
        onSelectOrg={
          can("organizations.read") ? (orgId) => go({ page: "organization", orgId }) : undefined
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title={TITLES[place.page]}
        actions={
          <OrganizationPicker
            orgId={place.orgId}
            onChange={(orgId) => switchTo({ ...place, orgId })}
          />
        }
      />
      {place.page === "activity" ? (
        <AuditLogView
          key={`${place.highRisk}-${place.orgId}`}
          orgId={place.orgId}
          startHighRisk={place.highRisk}
        />
      ) : null}
      {place.page === "sessions" ? (
        <GridmasterSecurityView
          key={`${place.view}-${place.orgId}`}
          orgId={place.orgId}
          startStatus={place.view}
        />
      ) : null}
      {place.page === "access" ? (
        <ImpersonationHistory key={place.orgId} orgId={place.orgId} />
      ) : null}
    </div>
  );
}
