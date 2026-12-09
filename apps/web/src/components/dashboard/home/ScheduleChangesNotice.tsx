"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState } from "react";
import type { MobileScheduleEntry, ScheduleChangesResponse } from "@dubgrid/contracts";
import {
  describeScheduleChangesLine,
  getCompactScheduleDateParts,
  getIsoDateInTimeZone,
  getScheduleEntryTimeRange,
  getScheduleMonthHeadings,
  getScheduleEntryTitle,
  newestScheduleChangeAt,
  scheduleChangeKind,
} from "@dubgrid/schedule-core";
import Modal from "@/components/Modal";
import { ShiftChangeCard } from "@/components/shift-change/ShiftChangeCard";
import { fetchScheduleChanges, markScheduleChangesSeen } from "@/features/schedule/client/api";
import { queryKeys } from "@/lib/query-keys";

/** One changed day: its Before and After, or only what happened when the organization hides what it was. */
function ChangedDay({ entry }: { entry: MobileScheduleEntry }) {
  const kind = scheduleChangeKind(entry.change);
  const { weekdayLabel, dayLabel } = getCompactScheduleDateParts(entry.date);
  const time = getScheduleEntryTimeRange(entry);
  const shiftChange = entry.change?.shiftChange ?? null;
  const word =
    kind === "added"
      ? { text: "Added", color: "var(--dg-color-success-text)" }
      : kind === "removed"
        ? { text: "Removed", color: "var(--dg-color-danger-text)" }
        : { text: "Changed", color: "var(--dg-color-warning-text)" };

  return (
    <li
      data-testid="schedule-change-day"
      style={{ alignItems: "flex-start", display: "flex", gap: 14 }}
    >
      <span
        style={{
          alignItems: "center",
          border: "1px solid var(--dg-color-border)",
          borderRadius: 9,
          display: "flex",
          flexDirection: "column",
          flexShrink: 0,
          padding: "4px 0",
          width: 40,
        }}
      >
        <span style={{ color: "var(--dg-color-text-secondary)", fontSize: 12, fontWeight: 600 }}>
          {weekdayLabel}
        </span>
        <span className="dg-tabular-nums" style={{ fontSize: 17, fontWeight: 700 }}>
          {dayLabel}
        </span>
      </span>
      {shiftChange && shiftChange.kind !== "none" ? (
        <ShiftChangeCard change={shiftChange} className="min-w-0 flex-1" />
      ) : (
        <div
          style={{
            background: "var(--dg-color-surface)",
            border: "1px solid var(--dg-color-border-subtle)",
            borderRadius: 10,
            display: "flex",
            flex: 1,
            flexDirection: "column",
            gap: 4,
            minWidth: 0,
            padding: "12px 14px",
          }}
        >
          <span style={{ alignItems: "baseline", display: "flex", flexWrap: "wrap", gap: 8 }}>
            <span style={{ color: "var(--dg-color-text-primary)", fontSize: 16, fontWeight: 700 }}>
              {getScheduleEntryTitle(entry)}
            </span>
            <span style={{ color: word.color, fontSize: 13, fontWeight: 600 }}>{word.text}</span>
          </span>
          {time ? (
            <span
              className="dg-tabular-nums"
              style={{
                color:
                  kind === "removed"
                    ? "var(--dg-color-text-muted)"
                    : "var(--dg-color-text-secondary)",
                fontSize: 14,
                textDecoration: kind === "removed" ? "line-through" : "none",
              }}
            >
              {time}
            </span>
          ) : null}
        </div>
      )}
    </li>
  );
}

/**
 * "Your schedule changed" at the top of Home after a publish that changed your
 * shifts (item 62). See what changed opens the summary, which marks it seen on
 * the web and in the app.
 */
export default function ScheduleChangesNotice({
  orgId,
  timeZone,
}: {
  orgId: string;
  timeZone: string | null;
}) {
  const queryClient = useQueryClient();
  const queryKey = [...queryKeys.shifts.all(orgId), "schedule-changes"];
  const query = useQuery({ queryKey, queryFn: () => fetchScheduleChanges(orgId) });
  const mutation = useMutation({
    mutationFn: (through: string) => markScheduleChangesSeen({ orgId, through }),
    onMutate: (through) => {
      queryClient.setQueryData<ScheduleChangesResponse>(queryKey, (current) =>
        current ? { seenAt: through, entries: [] } : current,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const [shown, setShown] = useState<MobileScheduleEntry[] | null>(null);
  const entries = query.data?.entries ?? [];
  const line = describeScheduleChangesLine(entries, timeZone);
  // Weekday tiles name each day; once the list leaves this week, month headings name the month.
  const headings = getScheduleMonthHeadings(
    (shown ?? []).map((entry) => entry.date),
    getIsoDateInTimeZone(new Date(), timeZone),
  );

  const open = () => {
    setShown(entries);
    const through = newestScheduleChangeAt(entries);
    if (through) mutation.mutate(through);
  };

  return (
    <>
      {line ? (
        <div
          data-testid="schedule-changes-notice"
          style={{
            alignItems: "center",
            background: "var(--dg-color-surface)",
            border: "1px solid var(--dg-color-border-subtle)",
            borderRadius: 16,
            display: "flex",
            flexWrap: "wrap",
            gap: 14,
            padding: "12px 14px 12px 16px",
          }}
        >
          <span
            aria-hidden
            style={{
              alignItems: "center",
              background: "var(--dg-color-brand)",
              borderRadius: 10,
              color: "var(--dg-color-text-inverse)",
              display: "flex",
              flexShrink: 0,
              height: 36,
              justifyContent: "center",
              width: 36,
            }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
          </span>
          <span style={{ display: "flex", flex: 1, flexDirection: "column", minWidth: 0 }}>
            <span style={{ color: "var(--dg-color-text-primary)", fontSize: 15, fontWeight: 600 }}>
              Your schedule changed
            </span>
            <span style={{ color: "var(--dg-color-text-muted)", fontSize: 13 }}>{line}</span>
          </span>
          <button type="button" className="dg-btn dg-btn-primary" onClick={open}>
            See what changed
          </button>
        </div>
      ) : null}
      {shown ? (
        <Modal
          title="What changed"
          onClose={() => setShown(null)}
          style={{ minWidth: 480 }}
          footer={
            <button type="button" className="dg-btn dg-btn-primary" onClick={() => setShown(null)}>
              Done
            </button>
          }
        >
          <ul
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 12,
              listStyle: "none",
              margin: 0,
              padding: 0,
            }}
          >
            {shown.map((entry, index) => (
              <Fragment key={`${entry.employeeId}:${entry.date}`}>
                {headings[index] ? (
                  <li className="dg-type-content-group-heading" style={{ paddingTop: 4 }}>
                    {headings[index]}
                  </li>
                ) : null}
                <ChangedDay entry={entry} />
              </Fragment>
            ))}
          </ul>
        </Modal>
      ) : null}
    </>
  );
}
