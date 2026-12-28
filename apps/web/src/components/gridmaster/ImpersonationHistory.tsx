"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchGridmasterImpersonationHistory,
  fetchOrganizationViewHistory,
  type OrganizationCountsQuery,
} from "@/features/gridmaster/client";
import { describeUserAgent } from "@/features/gridmaster/user-agent-label";
import { EmptyState } from "@/components/EmptyState";
import { Banner } from "@/components/ui/Banner";
import { SpanTabs } from "@/components/ui/span-tabs";
import { StatusPill } from "@/components/ui/status-pill";
import { Pagination } from "@/components/ui/pagination";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { ImpersonationHistoryEntry } from "@/types";
import { formatMoment } from "./person/person-format";
import { CellText, PlainTable, TableSkeleton, type TableColumn } from "./portal/PortalTable";
import { RecordDialog } from "./portal/RecordDialog";

const PAGE_SIZE = 50;

const END_REASONS: Record<string, string> = {
  manual: "Ended manually",
  expired: "Expired",
  navigation: "Ended on leaving",
};

type HistoryKind = "changes" | "view";

const KINDS: { value: HistoryKind; label: string }[] = [
  { value: "changes", label: "Impersonation" },
  { value: "view", label: "View only" },
];

const AS: Record<HistoryKind, string> = { changes: "Signed in as", view: "Seen as" };

function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function isImpersonationActive(entry: ImpersonationHistoryEntry, now: number): boolean {
  return entry.endedAt === null && Date.parse(entry.expiresAt) > now;
}

function minutesOf(entry: ImpersonationHistoryEntry, now: number): number {
  const end = Date.parse(entry.endedAt ?? entry.expiresAt);
  return Math.max(0, Math.round((Math.min(end, now) - Date.parse(entry.createdAt)) / 60_000));
}

const minutesLeft = (entry: ImpersonationHistoryEntry, now: number) =>
  Math.max(1, Math.ceil((Date.parse(entry.expiresAt) - now) / 60_000));

function endOf(entry: ImpersonationHistoryEntry, now: number): string {
  if (entry.endedAt) {
    const reason = END_REASONS[entry.endReason ?? ""] ?? entry.endReason;
    return [formatMoment(entry.endedAt), reason].filter(Boolean).join(". ");
  }
  return isImpersonationActive(entry, now)
    ? "Still open"
    : `Ran out ${formatMoment(entry.expiresAt)}`;
}

function columnsAt(now: number, kind: HistoryKind): TableColumn<ImpersonationHistoryEntry>[] {
  return [
    {
      id: "who",
      label: "Team member",
      cell: (entry) => (
        <CellText title={entry.gridmasterEmail} detail={`${AS[kind]} ${entry.targetEmail}`} />
      ),
    },
    {
      id: "organization",
      label: "Organization",
      cell: (entry) => entry.targetOrgName,
      from: "md",
    },
    {
      id: "reason",
      label: "Reason",
      cell: (entry) => entry.justification || "Not recorded",
      from: "lg",
    },
    {
      id: "started",
      label: "Started",
      cell: (entry) => formatMoment(entry.createdAt),
      from: "sm",
    },
    {
      id: "length",
      label: "Length",
      cell: (entry) =>
        isImpersonationActive(entry, now) ? (
          <StatusPill tone="warning">Open, {minutesLeft(entry, now)} min left</StatusPill>
        ) : (
          `${minutesOf(entry, now)} min`
        ),
    },
  ];
}

/** Who is acting as someone else now, and every past time it happened. */
export default function ImpersonationHistory({
  orgId,
  around = (list) => list,
}: {
  orgId?: string;
  /** Draws around the list, given what counts its rows. */
  around?: (list: ReactNode, counted: OrganizationCountsQuery) => ReactNode;
}) {
  const now = useNow();
  const [page, setPage] = useState(0);
  const [shownOrgId, setShownOrgId] = useState(orgId);
  if (shownOrgId !== orgId) {
    setShownOrgId(orgId);
    setPage(0);
  }
  const [kind, setKind] = useState<HistoryKind>("changes");
  const [opened, setOpened] = useState<ImpersonationHistoryEntry | null>(null);
  const fetchHistory =
    kind === "view" ? fetchOrganizationViewHistory : fetchGridmasterImpersonationHistory;
  const historyQuery = useQuery({
    queryKey: [...queryKeys.gridmaster.impersonationHistory(page, PAGE_SIZE, orgId), kind],
    queryFn: () => fetchHistory({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, orgId }),
    staleTime: 30_000,
  });
  const entries = historyQuery.data ?? [];
  // Whoever is inside an organization now comes first.
  const ordered = [
    ...entries.filter((entry) => isImpersonationActive(entry, now)),
    ...entries.filter((entry) => !isImpersonationActive(entry, now)),
  ];

  return around(
    <div className="flex flex-col gap-[18px]">
      <SpanTabs
        aria-label="Session type"
        className="self-start"
        items={KINDS}
        value={kind}
        onChange={(next) => {
          setKind(next);
          setPage(0);
        }}
      />
      {historyQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(
            historyQuery.error,
            "Couldn't load impersonation history. Refresh and try again.",
          )}
        </Banner>
      ) : null}
      {historyQuery.isLoading ? (
        <TableSkeleton />
      ) : historyQuery.error ? null : ordered.length === 0 ? (
        <EmptyState
          size="compact"
          title={kind === "view" ? "No view-only sessions" : "No impersonation sessions"}
        />
      ) : (
        <PlainTable
          label="Support sessions"
          columns={columnsAt(now, kind).filter(({ id }) => !orgId || id !== "organization")}
          rows={ordered}
          rowKey={(entry) => entry.sessionId}
          onOpen={(entry) => () => setOpened(entry)}
        />
      )}
      {page > 0 || entries.length >= PAGE_SIZE ? (
        <Pagination
          page={page + 1}
          hasNext={entries.length >= PAGE_SIZE}
          onPageChange={(next) => setPage(next - 1)}
          summary={`Showing ${page * PAGE_SIZE + 1} - ${page * PAGE_SIZE + entries.length}`}
        />
      ) : null}
      {opened ? (
        <RecordDialog
          title={opened.targetOrgName ?? "Support session"}
          subtitle={KINDS.find((item) => item.value === kind)?.label}
          facts={[
            ["Team member", opened.gridmasterEmail],
            [AS[kind], opened.targetEmail],
            ["Reason", opened.justification || "Not recorded"],
            ["Started", formatMoment(opened.createdAt)],
            ["Ended", endOf(opened, now)],
            ["IP address", opened.ipAddress ?? "Not recorded"],
            ["Device", opened.userAgent ? describeUserAgent(opened.userAgent) : "Not recorded"],
            ["Browser details", opened.userAgent ?? "Not recorded"],
            ["Session ID", opened.sessionId],
          ]}
          onClose={() => setOpened(null)}
        />
      ) : null}
    </div>,
    { of: kind === "view" ? "views" : "impersonation" },
  );
}
