"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { orderFocusAreasByDepartment } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Banner } from "@/components/ui/Banner";
import { StatusCard } from "@/components/ui/StatusCard";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import AuditLogView from "@/components/gridmaster/AuditLogView";
import { ViewAppButton } from "@/components/gridmaster/ViewAppButton";
import ReadOnlyScheduleView from "@/components/gridmaster/ReadOnlyScheduleView";
import { BillingTab } from "@/components/gridmaster/organization-detail/BillingTab";
import { ConfigTab } from "@/components/gridmaster/organization-detail/ConfigTab";
import { EmployeesTab } from "@/components/gridmaster/organization-detail/EmployeesTab";
import { InvitationsTab } from "@/components/gridmaster/organization-detail/InvitationsTab";
import { SettingsTab } from "@/components/gridmaster/organization-detail/SettingsTab";
import { OverviewTab } from "@/components/gridmaster/organization-detail/OverviewTab";
import { StaffListActions } from "@/components/gridmaster/organization-detail/StaffListActions";
import { UsersTab } from "@/components/gridmaster/organization-detail/UsersTab";
import { fetchEmployees } from "@/features/employees/client";
import { fetchGridmasterInvitations, fetchGridmasterOrgHealth } from "@/features/gridmaster/client";
import { oversightScoreHint } from "@/features/gridmaster/gridmaster-hints";
import type {
  PlatformOrganizationDetail,
  PlatformOrganizationSummary,
} from "@/features/gridmaster/organization-summary";
import {
  onlyBilling,
  organizationTabs,
  type OrganizationTab,
} from "@/features/gridmaster/portal-areas";
import { fetchOrganizationUsers } from "@/features/organization/client";
import {
  fetchAbsenceTypes,
  fetchCertifications,
  fetchCoverageRequirements,
  fetchDepartments,
  fetchFocusAreas,
  fetchIndicatorTypes,
  fetchJobDefinitions,
  fetchOrganizationRoles,
  fetchShiftCategories,
} from "@/features/settings/client";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { Organization } from "@/types";
import { formatDay, formatMoment } from "../person/person-format";
import { describeSetup, missingSetup, plural, sentence } from "./labels";
import { usePortal } from "./navigation";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalHeading,
  PortalLoadingRows,
} from "./PortalCard";
import { useBillingSummary } from "./PortalBilling";
import { LegalHoldCard } from "./LegalHoldCard";
import { PortalNotes } from "./PortalNotes";
import { OrganizationState } from "./PortalOrganizations";
import { useRemember } from "./recent";
import {
  usePortalOrganization,
  usePortalOrganizationHealth,
  usePortalOrganizations,
} from "./usePortalData";

const ACCESS: Record<PlatformOrganizationSummary["state"], string> = {
  active: "Open. Not locked.",
  locked: "Locked. Its billing needs attention, and only its Super Admins can open it.",
  suspended: "Suspended. Its members can't use the app.",
  archived: "Archived. Its members can't open it.",
};

const PURGE_DAYS = 90;

/** An archived organization is deleted for good 90 days later (F-203). */
function purgeDate(archivedAt: string): string {
  const date = new Date(archivedAt);
  date.setUTCDate(date.getUTCDate() + PURGE_DAYS);
  return formatDay(date.toISOString());
}

async function fetchOrganizationStaff(orgId: string) {
  const [active, inactive, removed] = await Promise.all([
    fetchEmployees(orgId, ["active"]),
    fetchEmployees(orgId, ["inactive"]),
    fetchEmployees(orgId, ["removed"]),
  ]);
  return { active, inactive, removed };
}

async function fetchOrganizationConfiguration(orgId: string) {
  const [
    focusAreas,
    departments,
    shiftCategories,
    jobs,
    certifications,
    orgRoles,
    indicatorTypes,
    absenceTypes,
    coverageRequirements,
  ] = await Promise.all([
    fetchFocusAreas(orgId, true),
    fetchDepartments(orgId, true),
    fetchShiftCategories(orgId, true),
    fetchJobDefinitions(orgId, true),
    fetchCertifications(orgId, true),
    fetchOrganizationRoles(orgId, true),
    fetchIndicatorTypes(orgId, true),
    fetchAbsenceTypes(orgId, true),
    fetchCoverageRequirements(orgId),
  ]);
  return {
    departments,
    coverageRequirements,
    focusAreas: orderFocusAreasByDepartment(focusAreas, departments),
    shiftCategories,
    jobs,
    certifications,
    orgRoles,
    indicatorTypes,
    absenceTypes,
  };
}

function Snapshot({ orgId }: { orgId: string }) {
  const health = usePortalOrganizationHealth(orgId);
  if (health.isLoading) {
    return (
      <PortalCard title="Status">
        <PortalLoadingRows />
      </PortalCard>
    );
  }
  if (!health.data) return null;
  const { supportSnapshot: snapshot, setup, riskFlags, oversightScore } = health.data;
  return (
    <PortalCard title="Status">
      <FactRow label="Setup" tone={setup.progress ? "warning" : "neutral"}>
        {setup.progress
          ? [
              describeSetup(setup.progress),
              setup.missing.length > 1 ? `${missingSetup(setup)}.` : null,
            ]
              .filter(Boolean)
              .join(" ")
          : "Complete"}
      </FactRow>
      <FactRow label="Risks" tone={riskFlags.length > 0 ? "warning" : "neutral"}>
        <Hint content={oversightScoreHint(riskFlags).map(hint)}>
          <span>
            {riskFlags.length > 0 ? riskFlags.map((flag) => sentence(flag)).join(", ") : "None"}.
            Scores {oversightScore} of 100.
          </span>
        </Hint>
      </FactRow>
      <FactRow label="People">
        {plural(snapshot.employeeCount, "person", "people")} on staff,{" "}
        {plural(snapshot.userCount, "account")}, {snapshot.activeUsers30d} active in the last 30
        days
      </FactRow>
      <FactRow label="Signed in now">
        {plural(snapshot.activeSessions, "session")}, {plural(snapshot.mobileDevices, "phone")}
      </FactRow>
      <FactRow label="Waiting">
        {plural(snapshot.openShiftRequests, "shift request")},{" "}
        {plural(snapshot.pendingInvitations, "invitation")}
      </FactRow>
      <FactRow label="Last sign-in">
        {snapshot.lastLoginAt ? formatMoment(snapshot.lastLoginAt) : "Never"}
      </FactRow>
      <FactRow label="Last publish">
        {snapshot.lastSchedulePublishAt ? formatMoment(snapshot.lastSchedulePublishAt) : "Never"}
        <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
          {plural(snapshot.scheduleCellsCreated30d, "shift")} added in the last 30 days
        </span>
      </FactRow>
      <FactRow label="Last settings change">
        {snapshot.recentSettingsChangeAt ? formatMoment(snapshot.recentSettingsChangeAt) : "Never"}
      </FactRow>
    </PortalCard>
  );
}

function OrganizationNotes({ organization }: { organization: Organization }) {
  return (
    <>
      {organization.archivedAt ? (
        <StatusCard
          aria-label="Organization status"
          icon="archived"
          title={`Archived ${formatDay(organization.archivedAt)}`}
          detail={`Unless it is restored, it is deleted for good on ${purgeDate(organization.archivedAt)}, with its staff data.`}
        />
      ) : null}
      {organization.suspendedAt ? (
        <StatusCard
          aria-label="Organization status"
          icon="suspended"
          title={`Suspended ${formatDay(organization.suspendedAt)}`}
          detail={organization.suspendedReason ? `Reason: ${organization.suspendedReason}` : null}
        />
      ) : null}
    </>
  );
}

/** One organization, with only the sections the viewer's role works on. */
export default function PortalOrganization({
  orgId,
  tab,
}: {
  orgId: string;
  tab?: OrganizationTab;
}) {
  const { access, can, back, switchTo, currentUserId } = usePortal();
  const queryClient = useQueryClient();
  const tabs = organizationTabs(access);
  const current = tabs.find((item) => item.value === tab)?.value ?? tabs[0]!.value;

  const organizations = usePortalOrganizations();
  const detail = usePortalOrganization(orgId);
  // Billing never sees the organization itself, so its name comes from its billing.
  const billing = useBillingSummary(onlyBilling(access));
  const summary = organizations.data?.find((entry) => entry.id === orgId);
  const billed = billing.data?.organizations.find((entry) => entry.orgId === orgId);
  const organization = detail.data?.organization;
  const name = organization?.name ?? summary?.name ?? billed?.orgName;
  const state = detail.data?.state ?? summary?.state;

  const staff = useQuery({
    queryKey: queryKeys.gridmaster.orgEmployees(orgId),
    queryFn: () => fetchOrganizationStaff(orgId),
    enabled: current === "staff",
    staleTime: 30_000,
  });
  const accounts = useQuery({
    queryKey: queryKeys.gridmaster.orgUsers(orgId),
    queryFn: () => fetchOrganizationUsers(orgId),
    enabled: current === "accounts",
    staleTime: 30_000,
  });
  const invitations = useQuery({
    queryKey: queryKeys.gridmaster.orgInvitations(orgId),
    queryFn: () => fetchGridmasterInvitations(orgId).then((result) => result.invitations ?? []),
    enabled: current === "invitations",
    staleTime: 30_000,
  });
  const configuration = useQuery({
    queryKey: queryKeys.gridmaster.orgConfig(orgId),
    queryFn: () => fetchOrganizationConfiguration(orgId),
    enabled: current === "configuration" || current === "settings",
    staleTime: 30_000,
  });

  function refreshAudit() {
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.auditAll() });
  }

  function handleUpdated(updated: Organization) {
    queryClient.setQueryData<PlatformOrganizationDetail>(
      queryKeys.gridmaster.org(orgId),
      (cached) => (cached ? { ...cached, organization: updated } : cached),
    );
    for (const queryKey of [
      queryKeys.gridmaster.allOrganizations(),
      queryKeys.gridmaster.dashboard(),
      queryKeys.gridmaster.overview(),
      queryKeys.gridmaster.orgHealth(orgId),
      queryKeys.gridmaster.billing(),
    ]) {
      void queryClient.invalidateQueries({ queryKey });
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.org(orgId), exact: true });
    refreshAudit();
  }

  useRemember(
    currentUserId,
    name
      ? {
          key: `organization-${orgId}`,
          title: name,
          subtitle: "Organization",
          place: { page: "organization", orgId },
        }
      : null,
  );

  const loading = organizations.isLoading || detail.isLoading || billing.isLoading;
  const failure = organizations.error ?? detail.error ?? billing.error;
  if (!loading && !name) {
    return failure ? (
      <div className="flex flex-col gap-[18px]">
        <PortalHeading title="Organization" onBack={back} />
        <Banner tone="danger">
          {formatClientErrorMessage(failure, "Couldn't load this organization. Try again.")}
        </Banner>
      </div>
    ) : (
      <EmptyState
        title="This organization is no longer available"
        description="It was deleted, or it is someone's Practice Mode copy, which only they can open. Its activity stays in the activity log."
        action={
          <Button className="dg-btn dg-btn-secondary" onClick={back}>
            Back
          </Button>
        }
      />
    );
  }

  const tabQuery = { staff, accounts, invitations, configuration, settings: configuration }[
    current as "staff"
  ];
  const firstSuperAdmin = detail.data?.firstSuperAdmin;

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title={name ?? "Organization"}
        subtitle={
          state ? (
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <OrganizationState state={state} />
              {summary?.slug ? `${summary.slug}.dubgrid.com` : null}
            </span>
          ) : undefined
        }
        onBack={back}
        actions={
          can("impersonation.view") && name && state !== "archived" ? (
            <ViewAppButton orgId={orgId} organizationName={name} primary />
          ) : null
        }
      />
      {organization ? <OrganizationNotes organization={organization} /> : null}
      {tabs.length > 1 ? (
        <UnderlineTabs<OrganizationTab>
          aria-label="Organization sections"
          idPrefix="portal-organization"
          items={tabs}
          value={current}
          onChange={(next) => switchTo({ page: "organization", orgId, tab: next })}
        />
      ) : null}
      <div
        {...(tabs.length > 1 ? underlineTabPanelProps("portal-organization", current) : {})}
        className="flex flex-col gap-[18px]"
      >
        {tabQuery?.error ? (
          <Banner tone="danger">
            {formatClientErrorMessage(
              tabQuery.error,
              "Couldn't load this section. Refresh and try again.",
            )}
          </Banner>
        ) : null}
        {tabQuery?.isLoading ? (
          <PortalCard>
            <PortalLoadingRows />
          </PortalCard>
        ) : null}

        {current === "overview" ? (
          organization ? (
            <OverviewTab key={orgId} organization={organization} onOrgUpdated={handleUpdated}>
              {can("organizations.read") ? <Snapshot orgId={orgId} /> : null}
              <PortalCard title="First Super Admin">
                <FactRow label="Name">{firstSuperAdmin?.name || "None"}</FactRow>
                <FactRow label="Email">{firstSuperAdmin?.email ?? "Not recorded"}</FactRow>
              </PortalCard>
            </OverviewTab>
          ) : can("organizations.read") ? (
            <PortalCard>
              <PortalLoadingRows />
            </PortalCard>
          ) : (
            <PortalCard title="Details">
              <FactRow label="Name">{name ?? "Loading"}</FactRow>
              {summary?.slug ? (
                <FactRow label="Web address">{summary.slug}.dubgrid.com</FactRow>
              ) : null}
              <FactRow label="Access" tone={state === "active" ? "neutral" : "warning"}>
                {state ? ACCESS[state] : "Loading"}
              </FactRow>
            </PortalCard>
          )
        ) : null}
        {current === "overview" || onlyBilling(access) ? <PortalNotes about={{ orgId }} /> : null}
        {current === "overview" && name && can("people.data.manage") ? (
          <LegalHoldCard about={{ orgId }} name={name} />
        ) : null}
        {current === "staff" && staff.data ? (
          <div className="flex flex-col gap-3">
            {organization ? (
              <StaffListActions
                organization={organization}
                onAdded={() => {
                  for (const queryKey of [
                    queryKeys.gridmaster.orgEmployees(orgId),
                    queryKeys.gridmaster.orgInvitations(orgId),
                    queryKeys.gridmaster.orgHealth(orgId),
                  ]) {
                    void queryClient.invalidateQueries({ queryKey });
                  }
                  refreshAudit();
                }}
              />
            ) : null}
            <EmployeesTab orgId={orgId} staff={staff.data} />
          </div>
        ) : null}
        {current === "accounts" && accounts.data ? (
          <UsersTab
            users={accounts.data}
            orgId={orgId}
            onUsersChanged={() => {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.gridmaster.orgUsers(orgId),
              });
              void queryClient.invalidateQueries({
                queryKey: queryKeys.gridmaster.orgInvitations(orgId),
              });
              refreshAudit();
            }}
          />
        ) : null}
        {current === "invitations" && invitations.data ? (
          <InvitationsTab
            invitations={invitations.data}
            orgId={orgId}
            organizationName={name ?? "this organization"}
            onRefresh={() => {
              void queryClient.invalidateQueries({
                queryKey: queryKeys.gridmaster.orgInvitations(orgId),
              });
              refreshAudit();
            }}
          />
        ) : null}
        {current === "schedule" ? (
          can("impersonation.change") && organization ? (
            <ReadOnlyScheduleView
              orgId={orgId}
              payPeriodStartDate={organization.payPeriodStartDate}
            />
          ) : (
            <PortalCard>
              <PortalEmptyRow>Select View app to see the schedule.</PortalEmptyRow>
            </PortalCard>
          )
        ) : null}
        {current === "billing" ? <BillingTab orgId={orgId} /> : null}
        {current === "settings" && configuration.data && organization ? (
          <SettingsTab
            key={orgId}
            organization={organization}
            absenceTypes={configuration.data.absenceTypes}
            shiftCategories={configuration.data.shiftCategories}
            jobs={configuration.data.jobs}
            onOrgUpdated={handleUpdated}
          />
        ) : null}
        {current === "configuration" && configuration.data && organization ? (
          <ConfigTab {...configuration.data} organization={organization} />
        ) : null}
        {current === "activity" ? (
          <AuditLogView
            orgId={orgId}
            title="Organization activity"
            timeZone={organization?.timezone ?? null}
          />
        ) : null}
      </div>
    </div>
  );
}
