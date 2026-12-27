"use client";

import { useState } from "react";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import AuditLogView from "@/components/gridmaster/AuditLogView";
import GridmasterComplianceView from "@/components/gridmaster/GridmasterComplianceView";
import GridmasterSecurityView from "@/components/gridmaster/GridmasterSecurityView";
import ImpersonationHistory from "@/components/gridmaster/ImpersonationHistory";
import { securityTabs, type SecurityTab } from "@/features/gridmaster/portal-areas";
import { usePortal } from "./navigation";
import { FindBox, PeopleResults } from "./PortalFind";
import { PortalHeading } from "./PortalCard";
import { useOwnerDashboard } from "./usePortalData";

function FindPeople() {
  const [term, setTerm] = useState("");
  return (
    <div className="flex flex-col gap-[18px]">
      <FindBox value={term} onChange={setTerm} label="Find a person by name or email" autoFocus />
      <PeopleResults term={term} />
    </div>
  );
}

export default function PortalSecurity({ tab }: { tab?: SecurityTab }) {
  const { access, switchTo, go, can } = usePortal();
  const { query } = useOwnerDashboard();
  const tabs = securityTabs(access);
  const current = tabs.find((item) => item.value === tab)?.value ?? tabs[0]!.value;
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title="Security" />
      <UnderlineTabs<SecurityTab>
        aria-label="Security sections"
        idPrefix="portal-security"
        items={tabs}
        value={current}
        onChange={(next) => switchTo({ page: "security", tab: next })}
      />
      <div {...underlineTabPanelProps("portal-security", current)}>
        {current === "people" ? <FindPeople /> : null}
        {current === "sessions" ? (
          <GridmasterSecurityView organizations={query.data?.organizations ?? []} />
        ) : null}
        {current === "impersonation" ? <ImpersonationHistory /> : null}
        {current === "activity" ? <AuditLogView /> : null}
        {current === "compliance" ? (
          <GridmasterComplianceView
            onSelectOrg={
              can("organizations.read") ? (orgId) => go({ page: "organization", orgId }) : undefined
            }
          />
        ) : null}
      </div>
    </div>
  );
}
