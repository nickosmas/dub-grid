"use client";

import { useState, type ReactNode } from "react";
import type { PlatformStaffRole } from "@dubgrid/authz";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import {
  fetchDataRequests,
  fetchGridmasterCompliance,
  fetchGridmasterOverview,
  fetchGridmasterSecurity,
  fetchPlatformTeam,
  fetchProblems,
  fetchUndeliveredInvitations,
} from "@/features/gridmaster/client";
import { PROBLEM_ROLES } from "@/features/gridmaster/problems";
import { teamMemberName, type PlatformTeamMember } from "@/features/gridmaster/team";
import { describeAuditEvent } from "@/lib/activity-log-utils";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { GridmasterAuditEventSummary, GridmasterOrgHealthSummary } from "@/types";
import { formatMoment } from "../person/person-format";
import { billingProblems } from "./billing-problems";
import { OpenSupportSessions, RevenueChart, SeatsChart, ActivityChart } from "./home-charts";
import { monthFigures, useBillingHistory } from "./home-figures";
import { FollowUps } from "./FollowUps";
import { holdersOf, homeTasks, type HomeTask } from "./home-tasks";
import { plural, sentence } from "./labels";
import { usePortal } from "./navigation";
import { isDown, usePlatformHealth } from "./PlatformHealth";
import { useBillingSummary } from "./PortalBilling";
import { PortalCard, PortalHeading, PortalRow } from "./PortalCard";
import { FigureGroup, KeyFigures, PortalSection, type KeyFigure } from "./PortalFigures";
import { FindBox, FindResults, MIN_FIND_LENGTH } from "./PortalFind";
import { useOrganizationsHealth } from "./PortalOrganizations";
import { CellText, PlainTable, TableSkeleton } from "./PortalTable";
import { readRecent } from "./recent";
import { useJobProblems } from "./PlatformJobs";
import { ServiceHealth, usePlatformJobs } from "./ServiceHealth";
import { SuccessionBanner } from "./Succession";
import { useOrganizationNamer, useOwnerDashboard } from "./usePortalData";

function useUndeliveredInvitations(enabled = true): number | undefined {
  return useQuery({
    queryKey: queryKeys.gridmaster.undeliveredInvitations(),
    queryFn: fetchUndeliveredInvitations,
    enabled,
    staleTime: 30_000,
  }).data?.count;
}

function useOpenDataRequests() {
  return useQuery({
    queryKey: queryKeys.gridmaster.dataRequests(null),
    queryFn: () => fetchDataRequests().then(({ requests }) => requests),
    staleTime: 30_000,
  }).data;
}

/** Records that don't add up. Someone with several jobs is told of each one by the job it belongs to. */
function useProblems(role?: PlatformStaffRole) {
  const { data } = useQuery({
    queryKey: queryKeys.gridmaster.problems(),
    queryFn: fetchProblems,
    // Stripe is asked each time, and records rarely change by the minute.
    staleTime: 5 * 60_000,
  });
  return {
    problems: data?.problems.filter(({ kind }) => !role || PROBLEM_ROLES[kind] === role),
    stripeUnchecked: data?.stripeUnchecked && (!role || role === "billing"),
  };
}

/** The activity of an organization that is gone still counts, but there is nothing to open. */
const isDeleted = (name: string) => name.startsWith("Deleted organization");
const TASKS_SHOWN = 8;

const count = (value: number | undefined) => value?.toLocaleString("en-US");

function Failure({ error }: { error: unknown }) {
  return error ? (
    <Banner tone="danger">
      {formatClientErrorMessage(error, "Couldn't load everything. Refresh and try again.")}
    </Banner>
  ) : null;
}

/** What needs someone, with whose job it is when the team is on hand to name. */
function Attention({
  tasks,
  team,
  loading,
}: {
  tasks: HomeTask[];
  team?: PlatformTeamMember[];
  loading: boolean;
}) {
  const { go } = usePortal();
  const [all, setAll] = useState(false);
  return (
    <PortalSection
      title="Needs attention"
      detail={loading || tasks.length === 0 ? undefined : String(tasks.length)}
      action={
        tasks.length > TASKS_SHOWN && !all
          ? { label: "Show all", onClick: () => setAll(true) }
          : undefined
      }
    >
      {loading ? (
        <TableSkeleton rows={4} />
      ) : tasks.length === 0 ? (
        <EmptyState size="inline" title="Nothing needs attention" />
      ) : (
        <PlainTable
          label="Needs attention"
          rows={all ? tasks : tasks.slice(0, TASKS_SHOWN)}
          rowKey={(task) => task.id}
          columns={[
            {
              id: "issue",
              label: "Issue",
              cell: (task) => (
                <CellText
                  title={
                    task.urgent ? (
                      <span className="flex flex-wrap items-center gap-2">
                        {task.title}
                        <StatusPill tone="danger">Urgent</StatusPill>
                      </span>
                    ) : (
                      task.title
                    )
                  }
                  detail={task.detail}
                />
              ),
            },
            ...(team
              ? [
                  {
                    id: "holder",
                    label: "Responsible",
                    from: "md" as const,
                    cell: (task: HomeTask) => {
                      const holder = task.role ? holdersOf(task.role, team)[0] : undefined;
                      return holder ? (
                        <span className="flex items-center gap-2">
                          <PersonAvatar
                            person={{ id: holder.id, userId: holder.id }}
                            name={teamMemberName(holder)}
                            size={24}
                          />
                          {teamMemberName(holder)}
                        </span>
                      ) : (
                        "You"
                      );
                    },
                  },
                ]
              : []),
            {
              id: "open",
              label: "",
              align: "right",
              cell: (task) => (
                <Button
                  className="dg-btn dg-btn-ghost dg-btn-sm"
                  aria-label={`${task.open.label}: ${task.title}`}
                  onClick={() => go(task.open.place)}
                >
                  Open
                </Button>
              ),
            },
          ]}
        />
      )}
    </PortalSection>
  );
}

function LowestHealth({ organizations }: { organizations: GridmasterOrgHealthSummary[] }) {
  const { go } = usePortal();
  const lowest = organizations
    .filter((org) => org.status !== "archived" && org.riskFlags.length > 0)
    .sort((left, right) => left.oversightScore - right.oversightScore)
    .slice(0, 5);
  return (
    <PortalSection
      title="Lowest health"
      action={{ label: "View all", onClick: () => go({ page: "organizations", view: "at-risk" }) }}
    >
      {lowest.length === 0 ? (
        <EmptyState size="inline" title="No organizations at risk" />
      ) : (
        <PlainTable
          label="Lowest health"
          rows={lowest}
          rowKey={(org) => org.orgId}
          onOpen={(org) => () => go({ page: "organization", orgId: org.orgId })}
          columns={[
            {
              id: "name",
              label: "Organization",
              cell: (org) => (
                <CellText title={org.orgName} detail={sentence(org.riskFlags.join(", "))} />
              ),
            },
            {
              id: "score",
              label: "Health",
              align: "right",
              cell: (org) => org.oversightScore,
            },
          ]}
        />
      )}
    </PortalSection>
  );
}

const Columns = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{children}</div>
);

function OwnerHome() {
  const { go } = usePortal();
  const { query: dashboard } = useOwnerDashboard();
  const overview = useQuery({
    queryKey: queryKeys.gridmaster.overview(),
    queryFn: fetchGridmasterOverview,
    staleTime: 30_000,
  });
  const billing = useBillingSummary(true);
  const history = useBillingHistory(true);
  const health = usePlatformHealth();
  const teamQuery = useQuery({
    queryKey: queryKeys.gridmaster.team(),
    queryFn: () => fetchPlatformTeam().then((result) => result.members),
    staleTime: 30_000,
  });
  const jobRuns = useJobProblems();
  const undeliveredInvitations = useUndeliveredInvitations();
  const dataRequests = useOpenDataRequests();
  const organizationsHealth = useOrganizationsHealth(true);
  const found = useProblems();
  const team = teamQuery.data ?? [];
  const data = overview.data;
  const tasks = homeTasks({
    organizations: organizationsHealth.data,
    overRetention: data?.complianceAlerts.dataRetentionRiskCount,
    billing: billingProblems(billing.data),
    down: downServices(health.data),
    jobs: jobRuns.data,
    undeliveredInvitations,
    dataRequests,
    ...found,
  });
  const organizations = dashboard.data?.organizations;
  const active = organizations?.filter((org) => !org.archivedAt && !org.suspendedAt).length;
  const money = monthFigures(history.data);
  const unread = (query: { error: unknown }) => (query.error ? null : undefined);
  const noHistory = history.data ? "None yet" : unread(history);

  return (
    <div className="flex flex-col gap-6">
      <PortalHeading title="Home" />
      <SuccessionBanner members={team} />
      <FollowUps />
      <Failure error={overview.error ?? billing.error ?? dashboard.error ?? history.error} />
      <KeyFigures
        items={[
          {
            label: "Active organizations",
            value: count(active) ?? unread(dashboard),
            detail: data ? `${data.orgRisk.suspendedCount} suspended` : undefined,
            onOpen: () => go({ page: "organizations", view: "active" }),
          },
          {
            label: "Billed seats",
            value: money?.seats ?? noHistory,
            detail: money?.seatsBefore,
            onOpen: () => go({ page: "billing" }),
          },
          {
            label: money ? `Revenue in ${money.month}` : "Revenue this month",
            value: money?.revenue ?? noHistory,
            detail: money?.revenueBefore,
            onOpen: () => go({ page: "billing", tab: "history" }),
          },
          {
            label: "Sessions used in 24 hours",
            value: count(data?.platformHealth.activeSessionCount) ?? unread(overview),
            detail: data
              ? plural(
                  data.platformHealth.activeMobileTokenCount,
                  "phone receives",
                  "phones receive",
                ) + " notifications"
              : undefined,
            onOpen: () => go({ page: "sessions" }),
          },
        ]}
      />
      <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Attention tasks={tasks} team={team} loading={overview.isLoading || billing.isLoading} />
          <Columns>
            <RevenueChart
              history={history}
              onOpen={() => go({ page: "billing", tab: "history" })}
            />
            <ActivityChart />
          </Columns>
          {data ? (
            <PortalSection title="All figures">
              <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
                <FigureGroup
                  title="Organizations"
                  lines={[
                    {
                      label: "Suspended",
                      value: data.orgRisk.suspendedCount,
                      onOpen: () => go({ page: "organizations", view: "suspended" }),
                    },
                    {
                      label: "Archived",
                      value: data.orgRisk.archivedCount,
                      onOpen: () => go({ page: "organizations", view: "archived" }),
                    },
                    {
                      label: "Setup not finished",
                      value: data.orgRisk.pendingSetupCount,
                      onOpen: () => go({ page: "organizations", view: "setup" }),
                    },
                    { label: "Never signed in", value: data.orgRisk.noLoginCount },
                    { label: "Invitations waiting", value: data.orgRisk.pendingInvitationCount },
                    { label: "Shift requests open", value: data.orgRisk.openShiftRequestCount },
                  ]}
                />
                <FigureGroup
                  title="People"
                  lines={[
                    {
                      label: "Accounts",
                      value: dashboard.data?.platformUserCount ?? "Not loaded",
                      onOpen: () => go({ page: "people" }),
                    },
                    {
                      label: "Staff",
                      value: dashboard.data
                        ? dashboard.data.stats.reduce((sum, stat) => sum + stat.employeeCount, 0)
                        : "Not loaded",
                    },
                    {
                      label: "Sessions unused for 30 days",
                      value: data.platformHealth.staleSessionCount,
                      onOpen: () => go({ page: "sessions", view: "stale" }),
                    },
                    { label: "Mobile devices", value: data.platformHealth.activeMobileTokenCount },
                  ]}
                />
                <FigureGroup
                  title="Billing"
                  lines={[
                    ["At risk", data.businessHealth.billingRiskCount],
                    ["Trials ending soon", data.businessHealth.trialEndingCount],
                    ["Trials not started", data.businessHealth.trialsNotStartedCount],
                    ["Not connected to Stripe", data.businessHealth.missingStripeCount],
                    ["Seat count mismatches", data.businessHealth.seatMismatchCount],
                  ].map(([label, value]) => ({
                    label: label as string,
                    value: value as number,
                    onOpen: () => go({ page: "billing" }),
                  }))}
                />
                <FigureGroup
                  title="Security"
                  lines={[
                    {
                      label: "Open impersonations",
                      value: data.complianceAlerts.activeImpersonationCount,
                      onOpen: () => go({ page: "access" }),
                    },
                    {
                      label: "Expired impersonations",
                      value: data.complianceAlerts.expiredUnendedImpersonationCount,
                      onOpen: () => go({ page: "access" }),
                    },
                    {
                      label: "High-risk changes",
                      value: data.complianceAlerts.highRiskAuditCount,
                      onOpen: () => go({ page: "activity", highRisk: true }),
                    },
                    {
                      label: "Keeping data past the limit",
                      value: data.complianceAlerts.dataRetentionRiskCount,
                      onOpen: () => go({ page: "compliance" }),
                    },
                    {
                      label: "Data requests",
                      value: data.complianceAlerts.gdprEventCount,
                      onOpen: () => go({ page: "compliance" }),
                    },
                  ]}
                />
                <FigureGroup
                  title="Activity"
                  lines={[
                    {
                      label: "Last 24 hours",
                      value: data.activitySummary.last24hCount,
                      onOpen: () => go({ page: "activity" }),
                    },
                    {
                      label: "Last 7 days",
                      value: data.activitySummary.last7dCount,
                      onOpen: () => go({ page: "activity" }),
                    },
                    ...data.activitySummary.topCategories.map((item) => ({
                      label: sentence(item.category),
                      value: item.count,
                    })),
                  ]}
                />
              </div>
            </PortalSection>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-6 max-xl:grid max-xl:gap-x-8 max-xl:lg:grid-cols-2">
          <OpenSupportSessions />
          {data ? <LowestHealth organizations={data.orgRisk.riskiestOrganizations} /> : null}
          {data && data.activitySummary.busiestOrganizations.length > 0 ? (
            <PortalSection title="Busiest organizations">
              <PlainTable
                label="Busiest organizations"
                rows={data.activitySummary.busiestOrganizations}
                rowKey={(org) => org.orgId}
                onOpen={(org) =>
                  isDeleted(org.orgName)
                    ? null
                    : () => go({ page: "organization", orgId: org.orgId, tab: "activity" })
                }
                columns={[
                  {
                    id: "name",
                    label: "Organization",
                    cell: (org) => (
                      <CellText
                        title={isDeleted(org.orgName) ? "Deleted organization" : org.orgName}
                        detail={org.reason}
                      />
                    ),
                  },
                  {
                    id: "changes",
                    label: "Changes",
                    align: "right",
                    cell: (org) => org.actionCount.toLocaleString("en-US"),
                  },
                ]}
              />
            </PortalSection>
          ) : null}
          <ServiceHealth />
        </div>
      </div>
    </div>
  );
}

function downServices(health: ReturnType<typeof usePlatformHealth>["data"]): string[] {
  return [
    isDown(health?.db) ? "The database" : null,
    isDown(health?.redis) ? "Redis" : null,
  ].filter((name): name is string => name !== null);
}

function SupportHome() {
  const { go, can, currentUserId } = usePortal();
  // Operations lists the same task further down for someone with both roles.
  const undeliveredInvitations = useUndeliveredInvitations(!can("organizations.read"));
  const found = useProblems("support");
  const tasks = homeTasks({ undeliveredInvitations, ...found });
  const [term, setTerm] = useState("");
  const [recent] = useState(() => readRecent(currentUserId));
  const searching = term.trim().length >= MIN_FIND_LENGTH;
  return (
    <div className="flex max-w-[720px] flex-col gap-4">
      <FindBox value={term} onChange={setTerm} label="Organization, person or email" autoFocus />
      {tasks.length > 0 ? <Attention tasks={tasks} loading={false} /> : null}
      {searching ? (
        <FindResults term={term} />
      ) : recent.length > 0 ? (
        <PortalCard title="Recently viewed">
          {recent.map((entry) => (
            <PortalRow
              key={entry.key}
              title={entry.title}
              subtitle={entry.subtitle}
              onOpen={() => go(entry.place)}
            />
          ))}
        </PortalCard>
      ) : null}
    </div>
  );
}

function RiskyChanges({ events }: { events: GridmasterAuditEventSummary[] }) {
  const { go } = usePortal();
  const nameOf = useOrganizationNamer();
  return (
    <PortalSection
      title="Latest high-risk changes"
      action={{ label: "View all", onClick: () => go({ page: "activity", highRisk: true }) }}
    >
      {events.length === 0 ? (
        <EmptyState size="inline" title="No high-risk changes" />
      ) : (
        <PlainTable
          label="Latest high-risk changes"
          rows={events.slice(0, 6)}
          rowKey={(event) => String(event.id)}
          columns={[
            {
              id: "change",
              label: "Change",
              cell: (event) => <CellText title={describeAuditEvent(event.action, event.details)} />,
            },
            {
              id: "organization",
              label: "Organization",
              from: "md",
              cell: (event) => nameOf(event.orgId),
            },
            {
              id: "by",
              label: "By",
              from: "sm",
              cell: (event) => event.actorEmail ?? "Not recorded",
            },
            { id: "time", label: "Time", cell: (event) => formatMoment(event.createdAt) },
          ]}
        />
      )}
    </PortalSection>
  );
}

function SecurityHome() {
  const { go } = usePortal();
  const security = useQuery({
    queryKey: queryKeys.gridmaster.security(),
    queryFn: fetchGridmasterSecurity,
    staleTime: 30_000,
  });
  const compliance = useQuery({
    queryKey: queryKeys.gridmaster.compliance(),
    queryFn: fetchGridmasterCompliance,
    staleTime: 30_000,
  });
  const found = useProblems("security");
  const data = security.data;
  const missing = security.error ? null : undefined;
  return (
    <>
      <Failure error={security.error ?? compliance.error} />
      <KeyFigures
        items={[
          {
            label: "Open impersonations",
            value: count(data?.impersonation.activeCount) ?? missing,
            onOpen: () => go({ page: "access" }),
          },
          {
            label: "Sessions used in 24 hours",
            value: count(data?.sessionSummary.active24h) ?? missing,
            onOpen: () => go({ page: "sessions", view: "active" }),
          },
          {
            label: "Sessions unused for 30 days",
            value: count(data?.sessionSummary.stale30d) ?? missing,
            onOpen: () => go({ page: "sessions", view: "stale" }),
          },
          {
            label: "Phones that receive notifications",
            value: count(data?.mobileDeviceSummary.active) ?? missing,
          },
        ]}
      />
      <Attention
        tasks={homeTasks({ overRetention: compliance.data?.dataRetentionRisk.length, ...found })}
        loading={compliance.isLoading}
      />
      <Columns>
        <ActivityChart />
        <OpenSupportSessions />
      </Columns>
      {data ? <RiskyChanges events={data.highRiskAuditEvents} /> : null}
    </>
  );
}

function OperationsHome() {
  const { go } = usePortal();
  const health = useOrganizationsHealth(true);
  const undeliveredInvitations = useUndeliveredInvitations();
  const data = health.data;
  const figure = (
    label: string,
    match: (org: GridmasterOrgHealthSummary) => boolean,
    view: "active" | "setup" | "suspended" | "archived",
  ): KeyFigure => ({
    label,
    value: count(data?.filter(match).length) ?? (health.error ? null : undefined),
    onOpen: () => go({ page: "organizations", view }),
  });
  return (
    <>
      <Failure error={health.error} />
      <KeyFigures
        items={[
          figure("Active organizations", (org) => org.status === "active", "active"),
          figure(
            "Setup not finished",
            (org) => org.status !== "archived" && org.setup.progress !== null,
            "setup",
          ),
          figure("Suspended", (org) => org.status === "suspended", "suspended"),
          figure("Archived", (org) => org.status === "archived", "archived"),
        ]}
      />
      <Attention
        tasks={homeTasks({ organizations: data, undeliveredInvitations })}
        loading={health.isLoading}
      />
      {data ? <LowestHealth organizations={data} /> : null}
    </>
  );
}

function BillingHome() {
  const { go } = usePortal();
  const found = useProblems("billing");
  const billing = useBillingSummary(true);
  const history = useBillingHistory(true);
  const money = monthFigures(history.data);
  const missing = history.data ? "None yet" : history.error ? null : undefined;
  return (
    <>
      <Failure error={billing.error ?? history.error} />
      <KeyFigures
        items={[
          {
            label: money ? `Revenue in ${money.month}` : "Revenue this month",
            value: money?.revenue ?? missing,
            detail: money?.revenueBefore,
            onOpen: () => go({ page: "billing", tab: "history" }),
          },
          {
            label: "Billed seats",
            value: money?.seats ?? missing,
            detail: money?.seatsBefore,
            onOpen: () => go({ page: "billing" }),
          },
          {
            label: "Trials ending soon",
            value:
              count(billing.data?.trialEndingSoon.length) ?? (billing.error ? null : undefined),
            onOpen: () => go({ page: "billing" }),
          },
          {
            label: "Failed invoices this month",
            value: money?.failed ?? missing,
            onOpen: () => go({ page: "billing", tab: "history" }),
          },
        ]}
      />
      <Attention
        tasks={homeTasks({ billing: billingProblems(billing.data), ...found })}
        loading={billing.isLoading}
      />
      <Columns>
        <RevenueChart history={history} onOpen={() => go({ page: "billing", tab: "history" })} />
        <SeatsChart history={history} />
      </Columns>
    </>
  );
}

function EngineeringHome() {
  const { go } = usePortal();
  const health = usePlatformHealth();
  const jobs = usePlatformJobs(true);
  const jobRuns = useJobProblems();
  return (
    <>
      <Failure error={health.error ?? jobs.error ?? jobRuns.error} />
      <KeyFigures
        items={[
          {
            label: "Jobs turned on",
            value: jobs.data
              ? `${jobs.data.jobsOn} of ${jobs.data.jobs}`
              : jobs.error
                ? null
                : undefined,
            onOpen: () => go({ page: "platform" }),
          },
          {
            label: "Features turned off",
            value: count(jobs.data?.featuresOff.length) ?? (jobs.error ? null : undefined),
            detail: jobs.data?.featuresOff.join(", ") || undefined,
            onOpen: () => go({ page: "platform" }),
          },
        ]}
      />
      <Attention
        tasks={homeTasks({ down: downServices(health.data), jobs: jobRuns.data })}
        loading={health.isLoading || jobRuns.isLoading}
      />
      <ServiceHealth />
    </>
  );
}

/** Home for the working roles: what each of someone's jobs needs, one after another. */
function TeamHome() {
  const { can } = usePortal();
  const support = can("people.record.read");
  return (
    <div className="flex flex-col gap-6">
      <PortalHeading title="Home" />
      <FollowUps />
      {support ? <SupportHome /> : null}
      {can("activity.read") ? <SecurityHome /> : null}
      {can("organizations.read") ? <OperationsHome /> : null}
      {can("billing.read") ? <BillingHome /> : null}
      {can("health.read") ? <EngineeringHome /> : null}
    </div>
  );
}

export default function PortalHome() {
  const { can } = usePortal();
  return can("numbers.read") ? <OwnerHome /> : <TeamHome />;
}
