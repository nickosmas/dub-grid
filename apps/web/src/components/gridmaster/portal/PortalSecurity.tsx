"use client";

import type { ReactNode } from "react";
import type { OrganizationCountsQuery } from "@/features/gridmaster/client";
import AuditLogView from "@/components/gridmaster/AuditLogView";
import GridmasterComplianceView from "@/components/gridmaster/GridmasterComplianceView";
import GridmasterSecurityView from "@/components/gridmaster/GridmasterSecurityView";
import ImpersonationHistory from "@/components/gridmaster/ImpersonationHistory";
import { usePortal, type PortalPlace } from "./navigation";
import { CountedByOrganization } from "./ByOrganization";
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
  const { orgId } = place;
  const choose = (next: string | undefined) => switchTo({ ...place, orgId: next });
  if (place.page === "compliance") {
    return (
      <GridmasterComplianceView
        orgId={orgId}
        onChooseOrg={choose}
        onSelectOrg={
          can("organizations.read") ? (id) => go({ page: "organization", orgId: id }) : undefined
        }
      />
    );
  }
  const beside = (one: string) => (list: ReactNode, query: OrganizationCountsQuery | null) => (
    <CountedByOrganization orgId={orgId} onChange={choose} query={query} noun={[one]}>
      {list}
    </CountedByOrganization>
  );
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title={TITLES[place.page]} />
      {place.page === "activity" ? (
        <AuditLogView
          key={String(place.highRisk)}
          orgId={orgId}
          startHighRisk={place.highRisk}
          around={beside("event")}
        />
      ) : null}
      {place.page === "sessions" ? (
        <GridmasterSecurityView
          key={place.view}
          orgId={orgId}
          startStatus={place.view}
          around={beside("session")}
        />
      ) : null}
      {place.page === "access" ? (
        <ImpersonationHistory orgId={orgId} around={beside("session")} />
      ) : null}
    </div>
  );
}
