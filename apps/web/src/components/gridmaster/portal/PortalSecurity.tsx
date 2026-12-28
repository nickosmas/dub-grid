"use client";

import AuditLogView from "@/components/gridmaster/AuditLogView";
import GridmasterComplianceView from "@/components/gridmaster/GridmasterComplianceView";
import GridmasterSecurityView from "@/components/gridmaster/GridmasterSecurityView";
import ImpersonationHistory from "@/components/gridmaster/ImpersonationHistory";
import { usePortal, type PortalPlace } from "./navigation";
import { PortalHeading } from "./PortalCard";
import { useOwnerDashboard } from "./usePortalData";

type SecurityPlace = Extract<
  PortalPlace,
  { page: "activity" | "sessions" | "access" | "compliance" }
>;

const TITLES: Record<SecurityPlace["page"], string> = {
  activity: "Activity log",
  sessions: "Sessions",
  access: "Support access",
  compliance: "Compliance",
};

export default function PortalSecurity({ place }: { place: SecurityPlace }) {
  const { go, can } = usePortal();
  const { query } = useOwnerDashboard();
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title={TITLES[place.page]} />
      {place.page === "activity" ? (
        <AuditLogView key={String(place.highRisk)} startHighRisk={place.highRisk} />
      ) : null}
      {place.page === "sessions" ? (
        <GridmasterSecurityView
          organizations={query.data?.organizations ?? []}
          key={place.view}
          startStatus={place.view}
        />
      ) : null}
      {place.page === "access" ? <ImpersonationHistory /> : null}
      {place.page === "compliance" ? (
        <GridmasterComplianceView
          onSelectOrg={
            can("organizations.read") ? (orgId) => go({ page: "organization", orgId }) : undefined
          }
        />
      ) : null}
    </div>
  );
}
