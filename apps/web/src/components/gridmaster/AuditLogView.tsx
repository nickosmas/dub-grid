"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useQuery, type Query } from "@tanstack/react-query";
import { formatDate } from "@dubgrid/schedule-core";
import {
  fetchAuditLogDayCounts,
  fetchGridmasterFullAuditLog,
  fetchGroupedAuditLog,
  type OrganizationCountsQuery,
} from "@/features/gridmaster/client";
import { Pagination } from "@/components/ui/pagination";
import { countActors, groupByDay, summarizeCategories } from "@/lib/activity-log-utils";
import { flattenActivityItems, type ActivityListItem } from "@/lib/audit/grouping";
import { formatActivityPeriodPhrase, shiftActivityPeriod } from "@/lib/activity-period";
import {
  PLATFORM_ACTIVITY_CATEGORIES,
  AUDIT_RESOURCE_TYPE_OPTIONS,
  getAuditCategoryOptions,
  ORG_ACTIVITY_CATEGORIES,
} from "@/lib/audit/registry";
import CustomSelect from "@/components/CustomSelect";
import { queryKeys } from "@/lib/query-keys";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { ActivityItemDialog } from "@/components/activity/ActivityLogParts";
import { ActivityTable } from "@/components/activity/ActivityTable";
import { ActivitySkeleton } from "@/components/activity/ActivitySkeleton";
import {
  ActivityPeriodStats,
  AutomaticUpdatesToggle,
} from "@/components/activity/ActivityPeriodStats";
import { withoutAutomatic } from "@/lib/audit/activity-view";
import { ActivityEmptyPeriod } from "@/components/activity/ActivityEmptyPeriod";
import { PeriodNavigator } from "@/components/activity/PeriodNavigator";
import { useActivityPeriod } from "@/components/activity/useActivityPeriod";
import type { FullAuditLogEntry } from "@/types";
import { Banner } from "@/components/ui/Banner";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";

const PAGE_SIZE = 100;

// The same actions as get_full_audit_log's p_high_risk_only (migration 021).
const HIGH_RISK_HINT = [
  "Billing, GDPR, Gridmaster account, impersonation and platform flag events",
  "Accounts deleted, audit log exports and feature flag changes",
  "Organizations archived or suspended",
  "Users deactivated, terminated, force-logged out or sent a password reset",
].map(hint);

export default function AuditLogView({
  orgId,
  title,
  initialActionFilter = "all",
  startHighRisk = false,
  timeZone = null,
  around = (log) => log,
}: {
  orgId?: string;
  title?: string;
  initialActionFilter?: string;
  startHighRisk?: boolean;
  /** The organization's zone. Absent for the platform-wide log, which is UTC. */
  timeZone?: string | null;
  /** Draws around the log, given what counts its rows, or null while a search is on. */
  around?: (log: ReactNode, counted: OrganizationCountsQuery | null) => ReactNode;
}) {
  const period = useActivityPeriod({ timeZone });

  const [page, setPage] = useState(0);
  // Where each page starts in the raw log; a grouped run makes pages uneven.
  const [pageOffsets, setPageOffsets] = useState<number[]>([0]);
  const [actionFilter, setActionFilter] = useState(initialActionFilter);
  const [resourceType, setResourceType] = useState("");
  const [target, setTarget] = useState("");
  const [highRiskOnly, setHighRiskOnly] = useState(startHighRisk);
  const [showAutomatic, setShowAutomatic] = useState(true);
  const [selectedItem, setSelectedItem] = useState<ActivityListItem<FullAuditLogEntry> | null>(
    null,
  );

  // Scoped to one organization, platform rows cannot appear at all.
  const categoryOptions = useMemo(
    () => getAuditCategoryOptions(orgId ? ORG_ACTIVITY_CATEGORIES : PLATFORM_ACTIVITY_CATEGORIES),
    [orgId],
  );

  const [shownOrgId, setShownOrgId] = useState(orgId);
  if (shownOrgId !== orgId) {
    // Another organization keeps the period and the filters it also has.
    setShownOrgId(orgId);
    setPage(0);
    setPageOffsets([0]);
    if (!categoryOptions.some((option) => option.value === actionFilter)) setActionFilter("all");
  }

  const trimmedTarget = target.trim();
  const hasFilters =
    actionFilter !== "all" ||
    resourceType !== "" ||
    trimmedTarget !== "" ||
    highRiskOnly ||
    !showAutomatic;

  const requestFilters = {
    orgId,
    actionPrefixes:
      categoryOptions.find((option) => option.value === actionFilter)?.prefixes ?? undefined,
    resourceType: resourceType || undefined,
    target: trimmedTarget || undefined,
    highRiskOnly,
  };

  const filterKey = JSON.stringify({
    actionFilter,
    resourceType,
    target: trimmedTarget,
    highRiskOnly,
    startAt: period.startAt,
    endAt: period.endAt,
  });

  // Another organization's rows never stand under this one's name while it loads.
  const scope = queryKeys.gridmaster.orgAudit(orgId ?? null, 0, 0)[2];
  const keepOrganization = <T,>(rows: T | undefined, query: Pick<Query, "queryKey"> | undefined) =>
    query?.queryKey[2] === scope ? rows : undefined;

  const auditQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgAudit(orgId ?? null, page, PAGE_SIZE, filterKey),
    queryFn: () =>
      fetchGroupedAuditLog({
        ...requestFilters,
        startDate: period.startAt,
        endDate: period.endAt,
        limit: PAGE_SIZE,
        offset: pageOffsets[page] ?? 0,
      }),
    staleTime: 30_000,
    placeholderData: keepOrganization,
  });

  const items = useMemo(() => auditQuery.data?.entries ?? [], [auditQuery.data]);
  const nextOffset = auditQuery.data?.nextOffset ?? null;
  const entries = useMemo(() => flattenActivityItems(items), [items]);
  const isEmpty = !auditQuery.isPending && entries.length === 0;

  const previousQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgAudit(orgId ?? null, -1, 1, `before:${filterKey}`),
    queryFn: () =>
      fetchGridmasterFullAuditLog({
        ...requestFilters,
        endDate: new Date(Date.parse(period.startAt) - 1).toISOString(),
        limit: 1,
      }),
    enabled: isEmpty && page === 0,
  });

  // The high-risk filter and free-text search live in the rows query's joins,
  // so the count endpoint can only be trusted without them.
  const countsEnabled = trimmedTarget.length === 0 && !highRiskOnly;
  const countsQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgAudit(orgId ?? null, -2, 0, `counts:${filterKey}`),
    queryFn: () =>
      fetchAuditLogDayCounts({
        orgId,
        startDate: period.startAt,
        endDate: period.endAt,
        timeZone,
        actionPrefixes: requestFilters.actionPrefixes,
        resourceType: requestFilters.resourceType,
      }),
    enabled: countsEnabled,
    staleTime: 30_000,
    placeholderData: keepOrganization,
  });
  const periodCounts = countsEnabled ? (countsQuery.data ?? null) : null;

  const groups = useMemo(
    () =>
      groupByDay(showAutomatic ? items : withoutAutomatic(items), {
        timeZone,
        todayDate: period.todayDate,
      }),
    [items, showAutomatic, timeZone, period.todayDate],
  );
  const categories = useMemo(() => summarizeCategories(entries), [entries]);

  const error = auditQuery.error
    ? formatClientErrorMessage(auditQuery.error, "Couldn't load the audit log.")
    : null;

  const restart = () => {
    setPage(0);
    setPageOffsets([0]);
  };
  const goTo = (move: () => void) => () => {
    move();
    restart();
  };
  const goToPage = (next: number) => {
    if (next > page && nextOffset !== null) {
      setPageOffsets((offsets) => [...offsets.slice(0, next), nextOffset]);
    }
    setPage(next);
  };
  const resetPage = <T,>(apply: (value: T) => void) => {
    return (value: T) => {
      apply(value);
      restart();
    };
  };

  const previousActivity = useMemo(() => {
    const entry = previousQuery.data?.[0];
    if (!entry) return null;
    const dateKey = entry.createdAt.slice(0, 10);
    return {
      label: `the latest activity, ${formatDate(dateKey, { month: "short", day: "numeric", year: "numeric" })}`,
      onJump: () => {
        period.jumpTo(dateKey);
        restart();
      },
    };
  }, [previousQuery.data]);

  return around(
    <>
      {title ? (
        <h2 className="dg-card-title" style={{ marginBottom: 12 }}>
          {title}
        </h2>
      ) : null}

      <div className="dg-activity-toolbar dg-field-raised">
        <PeriodNavigator
          unit={period.unit}
          label={period.label}
          anchorDate={period.anchorDate}
          isCurrent={period.isCurrent}
          nextDisabled={period.nextDisabled}
          onUnitChange={resetPage(period.setUnit)}
          onPrev={goTo(period.goPrev)}
          onNext={goTo(period.goNext)}
          onToday={goTo(period.goToday)}
          onJumpToDate={resetPage(period.jumpTo)}
          timeZoneNote={timeZone ? null : "Times shown in UTC"}
        />

        <div className="dg-activity-toolbar-filters">
          <CustomSelect
            value={actionFilter}
            options={categoryOptions.map(({ value, label }) => ({ value, label }))}
            onChange={resetPage(setActionFilter)}
            ariaLabel="Filter by activity type"
            fontSize={12}
          />
          <CustomSelect
            value={resourceType}
            options={AUDIT_RESOURCE_TYPE_OPTIONS}
            onChange={resetPage(setResourceType)}
            ariaLabel="Item type"
            fontSize={12}
          />
          <input
            className="dg-input"
            value={target}
            onChange={(event) => {
              setTarget(event.target.value);
              restart();
            }}
            placeholder="Search people or details"
            aria-label="Search people or details"
            style={{ width: 190, fontSize: "var(--dg-fs-caption)" }}
          />
          <Hint content={HIGH_RISK_HINT}>
            <label className="inline-flex items-center gap-1.5 text-[length:var(--dg-fs-caption)] font-semibold text-[var(--dg-color-text-muted)]">
              <input
                type="checkbox"
                checked={highRiskOnly}
                onChange={(event) => {
                  setHighRiskOnly(event.target.checked);
                  restart();
                }}
              />
              High risk
            </label>
          </Hint>
          <AutomaticUpdatesToggle checked={showAutomatic} onChange={setShowAutomatic} />
        </div>
      </div>

      {error ? (
        <Banner tone="danger" role="alert" className="mb-4">
          {error}
        </Banner>
      ) : auditQuery.isPending ? (
        <ActivitySkeleton rows={8} />
      ) : entries.length === 0 || groups.length === 0 ? (
        <ActivityEmptyPeriod
          periodPhrase={period.phrase}
          hasFilters={hasFilters}
          onClearFilters={() => {
            setActionFilter("all");
            setResourceType("");
            setTarget("");
            setHighRiskOnly(false);
            setShowAutomatic(true);
            restart();
          }}
          previousActivity={previousActivity}
        />
      ) : (
        <>
          <ActivityPeriodStats
            total={periodCounts?.total ?? entries.length}
            dayCount={periodCounts ? Object.keys(periodCounts.counts).length : groups.length}
            actorCount={countActors(entries)}
            categories={categories}
            periodPhrase={period.phrase}
            truncated={!periodCounts && nextOffset !== null}
          />

          <ActivityTable
            groups={groups}
            timeZone={timeZone}
            showOrganization={!orgId}
            highRiskOnly={highRiskOnly}
            dayCounts={showAutomatic ? periodCounts?.counts : undefined}
            onSelect={setSelectedItem}
          />

          {(page > 0 || nextOffset !== null) && (
            <Pagination
              className="mt-4"
              page={page + 1}
              hasNext={nextOffset !== null}
              onPageChange={(next) => goToPage(next - 1)}
            />
          )}
        </>
      )}

      {selectedItem ? (
        <ActivityItemDialog
          item={selectedItem}
          timeZone={timeZone}
          showOrganization={!orgId}
          showFullRecord
          onClose={() => setSelectedItem(null)}
        />
      ) : null}
    </>,
    countsEnabled
      ? {
          of: "activity",
          startDate: period.startAt,
          endDate: period.endAt,
          actionPrefixes: requestFilters.actionPrefixes,
          resourceType: requestFilters.resourceType,
        }
      : null,
  );
}
