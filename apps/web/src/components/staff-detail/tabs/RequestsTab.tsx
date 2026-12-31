"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { formatPeopleRequestMoment, type PeopleRequestReferences } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { ListRowsSkeleton } from "@/components/LoadingSkeletons";
import {
  PastPeopleRequestDetails,
  QuotedNote,
  RequestDetailColumn,
  WaitingPeopleRequestDetails,
} from "@/components/people-requests/PeopleRequestDetails";
import { PeopleRequestsLoadError } from "@/components/people-requests/PeopleRequestsLoadError";
import { momentParts, weekdayOf } from "@/components/people-requests/request-moment";
import { usePeopleRequestAnswer } from "@/components/people-requests/usePeopleRequestAnswer";
import { RequestPastRow, RequestWaitingRow } from "@/components/shift-requests/RequestRows";
import { RequestSteps } from "@/components/shift-requests/RequestSteps";
import { StatusPill } from "@/components/ui/status-pill";
import { MOBILE, useMediaQuery } from "@/hooks";
import { formatPersonPeriodLabel, monthPeriod } from "@/lib/person-period";
import {
  nearestRequestDate,
  requestRowsInRange,
  type PersonRequestRow,
} from "@/lib/person-requests";

interface RequestsTabProps {
  orgId: string;
  rows: { waiting: PersonRequestRow[]; past: PersonRequestRow[] } | undefined;
  loading: boolean;
  failed: boolean;
  onRetry: () => unknown;
  viewerUserId: string | null;
  references: PeopleRequestReferences;
  timeZone: string | null;
  range: { startDate: string; endDate: string };
  /** "this pay period", "between Sep 1 and Oct 15". */
  periodPhrase: string;
  /** Steps the past requests' period, beside their heading. */
  periodControl: ReactNode;
  /** Moves the page's period to the month holding this date. */
  onJumpToDate?: (date: string) => void;
}

function ShiftRequestDetails({
  row,
  timeZone,
}: {
  row: PersonRequestRow;
  timeZone: string | null;
}) {
  return (
    <RequestDetailColumn>
      {row.note ? (
        <QuotedNote
          heading={row.note.from ? `Note from ${row.note.from}` : "Manager note"}
          text={row.note.text}
        />
      ) : null}
      {row.steps.length > 0 || row.reason ? (
        <RequestSteps steps={row.steps} reason={row.reason} approved={row.approved} />
      ) : (
        <span className="dg-tabular-nums text-[length:var(--dg-fs-footnote)] text-[var(--dg-color-text-muted)]">
          Asked {formatPeopleRequestMoment(row.at, timeZone)}
        </span>
      )}
    </RequestDetailColumn>
  );
}

/** What waits from this person, whatever month it was asked in, then a period of what was answered. */
export function RequestsTab({
  orgId,
  rows,
  loading,
  failed,
  onRetry,
  viewerUserId,
  references,
  timeZone,
  range,
  periodPhrase,
  periodControl,
  onJumpToDate,
}: RequestsTabProps) {
  const compact = useMediaQuery(MOBILE);
  const answers = usePeopleRequestAnswer(orgId);
  const waiting = rows?.waiting ?? [];
  // The one request to answer opens by itself; there is nothing to choose between.
  const [chosenId, setChosenId] = useState<string | null | undefined>(undefined);
  const onlyAnswer = waiting.filter((row) => row.needsViewer && row.request);
  const openId =
    chosenId === undefined ? (onlyAnswer.length === 1 ? onlyAnswer[0]!.key : null) : chosenId;
  const toggle = (key: string) => setChosenId(openId === key ? null : key);

  if (loading) {
    return (
      <section aria-label="Requests">
        <ListRowsSkeleton rows={4} label="Loading requests" />
      </section>
    );
  }

  const past = rows?.past ?? [];
  const shown = requestRowsInRange(past, range);
  const elsewhere = nearestRequestDate(past, range);

  return (
    <section aria-label="Requests" className="flex flex-col gap-6">
      {failed ? (
        <PeopleRequestsLoadError hasRequests={waiting.length + past.length > 0} onRetry={onRetry} />
      ) : null}
      {waiting.length > 0 ? (
        <section aria-labelledby="person-requests-waiting" className="flex flex-col gap-2">
          <h2 id="person-requests-waiting" className="dg-section-heading">
            Waiting
          </h2>
          <ul className="m-0 list-none border-t border-[var(--dg-color-border-subtle)] p-0">
            {waiting.map((row) => (
              <RequestWaitingRow
                key={row.key}
                requestId={row.key}
                detailsId={`person-request-${row.key}`}
                weekday={weekdayOf(row.at, timeZone)}
                date={momentParts(row.at, timeZone).date}
                who={row.title}
                spoken={row.title}
                summary={[row.detail, row.waitingOn].filter(Boolean).join(" · ")}
                actions={
                  row.reviewHref ? (
                    <Link href={row.reviewHref} className="dg-btn dg-btn-secondary dg-btn-sm">
                      Review
                    </Link>
                  ) : null
                }
                isOpen={openId === row.key}
                onToggle={() => toggle(row.key)}
                compact={compact}
              >
                {row.request &&
                (row.needsViewer || row.request.requesterUserId === viewerUserId) ? (
                  <WaitingPeopleRequestDetails
                    request={row.request}
                    answers={answers}
                    isOwn={!row.needsViewer}
                    references={references}
                    timeZone={timeZone}
                  />
                ) : (
                  <ShiftRequestDetails row={row} timeZone={timeZone} />
                )}
              </RequestWaitingRow>
            ))}
          </ul>
        </section>
      ) : null}

      {failed && past.length === 0 ? null : (
        <section aria-labelledby="person-requests-past" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="person-requests-past" className="dg-section-heading">
              Past requests
            </h2>
            {past.length > 0 ? periodControl : null}
          </div>
          {shown.length === 0 ? (
            <EmptyState
              size="compact"
              title={past.length > 0 ? `No past requests ${periodPhrase}` : "No past requests"}
              action={
                elsewhere && onJumpToDate ? (
                  <Button
                    type="button"
                    className="dg-btn dg-btn-secondary dg-btn-sm"
                    onClick={() => onJumpToDate(elsewhere)}
                  >
                    Jump to {formatPersonPeriodLabel(monthPeriod(elsewhere))}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <ul className="m-0 list-none border-t border-[var(--dg-color-border-subtle)] p-0">
              {shown.map((row) => {
                const { date, time } = momentParts(row.at, timeZone);
                return (
                  <RequestPastRow
                    key={row.key}
                    requestId={row.key}
                    detailsId={`person-request-${row.key}`}
                    date={date}
                    time={time}
                    title={row.title}
                    summary={row.detail}
                    pill={
                      <StatusPill dot={false} tone={row.approved ? "success" : "neutral"}>
                        {row.outcome}
                      </StatusPill>
                    }
                    isOpen={openId === row.key}
                    onToggle={() => toggle(row.key)}
                    compact={compact}
                  >
                    {row.request ? (
                      <PastPeopleRequestDetails
                        request={row.request}
                        viewerUserId={viewerUserId}
                        timeZone={timeZone}
                      />
                    ) : (
                      <ShiftRequestDetails row={row} timeZone={timeZone} />
                    )}
                  </RequestPastRow>
                );
              })}
            </ul>
          )}
        </section>
      )}
      {answers.dialog}
    </section>
  );
}
