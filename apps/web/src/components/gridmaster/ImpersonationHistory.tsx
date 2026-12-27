"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchGridmasterImpersonationHistory,
  fetchOrganizationViewHistory,
} from "@/features/gridmaster/client";
import { describeUserAgent } from "@/features/gridmaster/user-agent-label";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { SpanTabs } from "@/components/ui/span-tabs";
import { Pagination } from "@/components/ui/pagination";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { ImpersonationHistoryEntry } from "@/types";
import { formatMoment } from "./person/person-format";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalLoadingRows,
  PortalRow,
} from "./portal/PortalCard";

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

function SessionRow({ entry, now }: { entry: ImpersonationHistoryEntry; now: number }) {
  const [open, setOpen] = useState(false);
  const active = isImpersonationActive(entry, now);
  const left = Math.max(1, Math.ceil((Date.parse(entry.expiresAt) - now) / 60_000));
  return (
    <div>
      <PortalRow
        title={`${entry.gridmasterEmail} as ${entry.targetEmail}`}
        subtitle={[entry.targetOrgName, entry.justification].filter(Boolean).join(" · ")}
        meta={
          active
            ? `${left} min left`
            : `${formatMoment(entry.createdAt)}, ${minutesOf(entry, now)} min`
        }
        actions={
          <Button
            className="dg-btn dg-btn-ghost dg-btn-sm"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
          >
            {open ? "Hide details" : "Details"}
          </Button>
        }
      />
      {open ? (
        <div className="border-t border-[var(--dg-color-border-light)] [&>*+*]:border-t [&>*+*]:border-[var(--dg-color-border-light)]">
          <FactRow label="Reason">{entry.justification || "Not recorded"}</FactRow>
          <FactRow label="Started">{formatMoment(entry.createdAt)}</FactRow>
          <FactRow label="Ended">
            {entry.endedAt
              ? `${formatMoment(entry.endedAt)}. ${END_REASONS[entry.endReason ?? ""] ?? entry.endReason ?? ""}`
              : active
                ? "Still open"
                : `Ran out ${formatMoment(entry.expiresAt)}`}
          </FactRow>
          <FactRow label="IP address">{entry.ipAddress ?? "Not recorded"}</FactRow>
          <FactRow label="Device">
            {entry.userAgent ? describeUserAgent(entry.userAgent) : "Not recorded"}
          </FactRow>
        </div>
      ) : null}
    </div>
  );
}

/** Who is acting as someone else now, and every past time it happened. */
export default function ImpersonationHistory() {
  const now = useNow();
  const [page, setPage] = useState(0);
  const [kind, setKind] = useState<HistoryKind>("changes");
  const fetchHistory =
    kind === "view" ? fetchOrganizationViewHistory : fetchGridmasterImpersonationHistory;
  const historyQuery = useQuery({
    queryKey: [...queryKeys.gridmaster.impersonationHistory(page, PAGE_SIZE), kind],
    queryFn: () => fetchHistory({ limit: PAGE_SIZE, offset: page * PAGE_SIZE }),
    staleTime: 30_000,
  });
  const entries = historyQuery.data ?? [];
  const active = entries.filter((entry) => isImpersonationActive(entry, now));
  const past = entries.filter((entry) => !isImpersonationActive(entry, now));

  return (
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
            "We couldn't load impersonation history. Refresh and try again.",
          )}
        </Banner>
      ) : null}
      {page === 0 ? (
        <PortalCard title="Active sessions">
          {historyQuery.isLoading ? (
            <PortalLoadingRows rows={1} />
          ) : active.length === 0 ? (
            <PortalEmptyRow>
              {kind === "view"
                ? "No active view-only sessions."
                : "No active impersonation sessions."}
            </PortalEmptyRow>
          ) : (
            active.map((entry) => <SessionRow key={entry.sessionId} entry={entry} now={now} />)
          )}
        </PortalCard>
      ) : null}
      <PortalCard title="Past sessions">
        {historyQuery.isLoading ? (
          <PortalLoadingRows />
        ) : past.length === 0 ? (
          <PortalEmptyRow>No past sessions.</PortalEmptyRow>
        ) : (
          past.map((entry) => <SessionRow key={entry.sessionId} entry={entry} now={now} />)
        )}
      </PortalCard>
      {page > 0 || entries.length >= PAGE_SIZE ? (
        <Pagination
          page={page + 1}
          hasNext={entries.length >= PAGE_SIZE}
          onPageChange={(next) => setPage(next - 1)}
          summary={`Showing ${page * PAGE_SIZE + 1} - ${page * PAGE_SIZE + entries.length}`}
        />
      ) : null}
    </div>
  );
}
