"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import { fetchGridmasterOverview, fetchPlatformTeam } from "@/features/gridmaster/client";
import { teamMemberName, type PlatformTeamMember } from "@/features/gridmaster/team";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { billingProblems } from "./billing-problems";
import { holdersOf, homeTasks, type HomeTask } from "./home-tasks";
import { plural, sentence } from "./labels";
import { usePortal, type HomeTab } from "./navigation";
import { isDown, usePlatformHealth } from "./PlatformHealth";
import { useBillingSummary } from "./PortalBilling";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalHeading,
  PortalLoadingRows,
  PortalRow,
} from "./PortalCard";
import { FindBox, FindResults, MIN_FIND_LENGTH } from "./PortalFind";
import { readRecent } from "./recent";
import { SuccessionBanner, usePendingSuccession } from "./Succession";
import { useOwnerDashboard } from "./usePortalData";

/** The activity of an organization that is gone still counts, but there is nothing to open. */
const isDeleted = (name: string) => name.startsWith("Deleted organization");

const small = "dg-btn dg-btn-secondary dg-btn-sm";

function TaskRow({ task, team }: { task: HomeTask; team: PlatformTeamMember[] }) {
  const { go } = usePortal();
  const holder = holdersOf(task.role, team)[0];
  return (
    <PortalRow
      avatar={
        holder ? (
          <PersonAvatar
            person={{ id: holder.id, userId: holder.id }}
            name={teamMemberName(holder)}
            size={36}
          />
        ) : undefined
      }
      title={task.title}
      subtitle={holder ? `${task.detail} ${teamMemberName(holder)} is responsible.` : task.detail}
      actions={
        <Button className={small} onClick={() => go(task.open.place)}>
          {task.open.label}
        </Button>
      }
    />
  );
}

function OwnerHome({ tab }: { tab: HomeTab }) {
  const { switchTo, go } = usePortal();
  const { query: dashboard } = useOwnerDashboard();
  const overview = useQuery({
    queryKey: queryKeys.gridmaster.overview(),
    queryFn: fetchGridmasterOverview,
    staleTime: 30_000,
  });
  const billing = useBillingSummary(true);
  const health = usePlatformHealth();
  const teamQuery = useQuery({
    queryKey: queryKeys.gridmaster.team(),
    queryFn: () => fetchPlatformTeam().then((result) => result.members),
    staleTime: 30_000,
  });
  const team = teamQuery.data ?? [];
  const down = [
    isDown(health.data?.db) ? "The database" : null,
    isDown(health.data?.redis) ? "Redis" : null,
  ].filter((name): name is string => name !== null);
  const tasks = homeTasks({
    overview: overview.data,
    billing: billingProblems(billing.data),
    down,
  });
  const awaitsAnswer = usePendingSuccession() !== null;
  const open = tasks.length + (awaitsAnswer ? 1 : 0);
  const loading = overview.isLoading || billing.isLoading;
  const failure = overview.error ?? billing.error ?? dashboard.error;
  const withTeam = tasks.filter((task) => holdersOf(task.role, team).length > 0).length;
  const now = tasks.filter((task) => task.urgent);
  const later = tasks.filter((task) => !task.urgent);
  const data = overview.data;
  const organizations = dashboard.data?.organizations ?? [];
  const staffCount = (dashboard.data?.stats ?? []).reduce(
    (total, stat) => total + stat.employeeCount,
    0,
  );

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title={
          loading || tab === "numbers"
            ? "Home"
            : open === 0
              ? "No items need attention"
              : `${plural(open, "item needs", "items need")} attention`
        }
        subtitle={
          !loading && tab === "todo" && withTeam > 0
            ? `Your team is responsible for ${withTeam}.`
            : undefined
        }
      />
      <SuccessionBanner members={team} />
      {failure ? (
        <Banner tone="danger">
          {formatClientErrorMessage(failure, "We couldn't load everything. Refresh and try again.")}
        </Banner>
      ) : null}
      <UnderlineTabs<HomeTab>
        aria-label="Home sections"
        idPrefix="portal-home"
        items={[
          { value: "todo", label: "To do" },
          { value: "numbers", label: "Numbers" },
        ]}
        value={tab}
        onChange={(next) => switchTo({ page: "home", tab: next })}
      />
      <div {...underlineTabPanelProps("portal-home", tab)} className="flex flex-col gap-[18px]">
        {loading ? (
          <PortalCard>
            <PortalLoadingRows />
          </PortalCard>
        ) : tab === "todo" ? (
          <>
            {now.length > 0 ? (
              <PortalCard title="Urgent">
                {now.map((task) => (
                  <TaskRow key={task.id} task={task} team={team} />
                ))}
              </PortalCard>
            ) : null}
            {later.length > 0 ? (
              <PortalCard title="Not urgent">
                {later.map((task) => (
                  <TaskRow key={task.id} task={task} team={team} />
                ))}
              </PortalCard>
            ) : null}
            {open === 0 && !failure ? (
              <PortalCard>
                <PortalEmptyRow>There are no open issues.</PortalEmptyRow>
              </PortalCard>
            ) : null}
          </>
        ) : data ? (
          <>
            <PortalCard
              title="Organizations"
              actions={
                <Button className={small} onClick={() => go({ page: "organizations" })}>
                  See organizations
                </Button>
              }
            >
              <FactRow label="Active">
                {organizations.filter((org) => !org.archivedAt && !org.suspendedAt).length}
              </FactRow>
              <FactRow label="Suspended">{data.orgRisk.suspendedCount}</FactRow>
              <FactRow label="Archived">{data.orgRisk.archivedCount}</FactRow>
              <FactRow label="Never signed in">{data.orgRisk.noLoginCount}</FactRow>
              <FactRow label="Setup not finished">{data.orgRisk.pendingSetupCount}</FactRow>
              <FactRow label="Invitations waiting">{data.orgRisk.pendingInvitationCount}</FactRow>
              <FactRow label="Shift requests open">{data.orgRisk.openShiftRequestCount}</FactRow>
            </PortalCard>
            <PortalCard
              title="People"
              actions={
                <Button className={small} onClick={() => go({ page: "security", tab: "sessions" })}>
                  See sessions
                </Button>
              }
            >
              <FactRow label="Accounts">
                {(dashboard.data?.platformUserCount ?? 0).toLocaleString("en-US")}
              </FactRow>
              <FactRow label="Staff">{staffCount.toLocaleString("en-US")}</FactRow>
              <FactRow label="Signed in now">{data.platformHealth.activeSessionCount}</FactRow>
              <FactRow label="Sessions unused for 30 days">
                {data.platformHealth.staleSessionCount}
              </FactRow>
              <FactRow label="Mobile devices">{data.platformHealth.activeMobileTokenCount}</FactRow>
            </PortalCard>
            <PortalCard
              title="Billing"
              actions={
                <Button className={small} onClick={() => go({ page: "billing" })}>
                  See billing
                </Button>
              }
            >
              <FactRow label="At risk">{data.businessHealth.billingRiskCount}</FactRow>
              <FactRow label="Trials ending soon">{data.businessHealth.trialEndingCount}</FactRow>
              <FactRow label="Trials not started">
                {data.businessHealth.trialsNotStartedCount}
              </FactRow>
              <FactRow label="Not connected to Stripe">
                {data.businessHealth.missingStripeCount}
              </FactRow>
              <FactRow label="Seat count mismatches">
                {data.businessHealth.seatMismatchCount}
              </FactRow>
            </PortalCard>
            <PortalCard
              title="Security"
              actions={
                <Button
                  className={small}
                  onClick={() => go({ page: "security", tab: "compliance" })}
                >
                  See compliance
                </Button>
              }
            >
              <FactRow label="Active impersonations">
                {data.complianceAlerts.activeImpersonationCount}
              </FactRow>
              <FactRow label="Expired impersonations">
                {data.complianceAlerts.expiredUnendedImpersonationCount}
              </FactRow>
              <FactRow label="High-risk changes">
                {data.complianceAlerts.highRiskAuditCount}
              </FactRow>
              <FactRow label="Keeping data past the limit">
                {data.complianceAlerts.dataRetentionRiskCount}
              </FactRow>
              <FactRow label="Data requests">{data.complianceAlerts.gdprEventCount}</FactRow>
            </PortalCard>
            <PortalCard
              title="Activity"
              actions={
                <Button className={small} onClick={() => go({ page: "security", tab: "activity" })}>
                  See activity
                </Button>
              }
            >
              <FactRow label="Last 24 hours">
                {plural(data.activitySummary.last24hCount, "change")}
              </FactRow>
              <FactRow label="Last 7 days">
                {plural(data.activitySummary.last7dCount, "change")}
              </FactRow>
              {data.activitySummary.topCategories.length > 0 ? (
                <FactRow label="Mostly">
                  {data.activitySummary.topCategories
                    .map(
                      ({ category, count }) =>
                        `${sentence(category)} ${count.toLocaleString("en-US")}`,
                    )
                    .join(", ")}
                </FactRow>
              ) : null}
            </PortalCard>
            {data.activitySummary.busiestOrganizations.length > 0 ? (
              <PortalCard title="Busiest organizations">
                {data.activitySummary.busiestOrganizations.map((org) => (
                  <PortalRow
                    key={org.orgId}
                    title={isDeleted(org.orgName) ? "Deleted organization" : org.orgName}
                    subtitle={org.reason}
                    meta={plural(org.actionCount, "change")}
                    tone={org.classification === "review_recommended" ? "warning" : "neutral"}
                    onOpen={
                      isDeleted(org.orgName)
                        ? undefined
                        : () => go({ page: "organization", orgId: org.orgId })
                    }
                  />
                ))}
              </PortalCard>
            ) : null}
            {data.orgRisk.riskiestOrganizations.length > 0 ? (
              <PortalCard title="Organizations most at risk">
                {data.orgRisk.riskiestOrganizations.map((org) => (
                  <PortalRow
                    key={org.orgId}
                    title={org.orgName}
                    subtitle={
                      org.riskFlags.length > 0 ? org.riskFlags.map(sentence).join(", ") : "No risks"
                    }
                    meta={`${org.oversightScore} of 100`}
                    onOpen={() => go({ page: "organization", orgId: org.orgId })}
                  />
                ))}
              </PortalCard>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

function SupportHome() {
  const { go, currentUserId } = usePortal();
  const [term, setTerm] = useState("");
  const [recent] = useState(() => readRecent(currentUserId));
  const searching = term.trim().length >= MIN_FIND_LENGTH;
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title="Find an organization or person" />
      <FindBox value={term} onChange={setTerm} label="Name or email" autoFocus />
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

export default function PortalHome({ tab = "todo" }: { tab?: HomeTab }) {
  const { can } = usePortal();
  return can("numbers.read") ? <OwnerHome tab={tab} /> : <SupportHome />;
}
