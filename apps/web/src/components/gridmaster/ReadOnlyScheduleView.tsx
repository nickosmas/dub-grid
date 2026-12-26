"use client";

import { useMemo, useState } from "react";
import { useTheme } from "next-themes";
import { useQuery } from "@tanstack/react-query";
import { resolveShiftPillColors } from "@/lib/colors";
import { Button } from "@/components/Button";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { coverageShortHint } from "@/features/gridmaster/gridmaster-hints";
import { sectionStyle } from "@/lib/styles";
import { EmptyState } from "@/components/EmptyState";
import { addDays, formatDateKey } from "@/lib/utils";
import { getScheduleStartForSpan } from "@/lib/schedule-view";
import { queryKeys } from "@/lib/query-keys";
import {
  formatClientErrorMessage,
  formatShiftRequestStatusLabel,
  formatShiftRequestTypeLabel,
} from "@/lib/client-facing";
import {
  fetchGridmasterReadOnlySchedule,
  type GridmasterReadOnlyShiftRow as ShiftRow,
} from "@/features/gridmaster/client";
import {
  gmHeaderStyle,
  gmTableStyle,
  gmTdStyle,
  gmThStyle,
} from "@/components/gridmaster/table-styles";
import { tintStripeCss } from "@/lib/absence-stripes";
import { Banner } from "@/components/ui/Banner";

function formatDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function getAssignmentStyle(
  assignment: ShiftRow["assignmentDetails"][number],
  isDarkTheme: boolean,
) {
  if (!assignment.color) {
    return {
      background: "var(--dg-color-bg-secondary)",
      borderColor: "transparent",
      color: assignment.text ?? "var(--dg-color-text-primary)",
    };
  }
  const resolved = resolveShiftPillColors(
    {
      color: assignment.color,
      text: assignment.text ?? "var(--dg-color-text-primary)",
      border: assignment.border ?? "var(--dg-color-border)",
    },
    isDarkTheme,
  );
  return {
    background: resolved.color,
    borderColor: "transparent",
    color: resolved.text,
  };
}

function formatRequestIndicator(request: ShiftRow["requestIndicators"][number]) {
  const relation = request.relation === "target" ? "target person" : "requester";
  return `${formatShiftRequestTypeLabel(request.type)} request - ${formatShiftRequestStatusLabel(request.status).toLowerCase()} (${relation})`;
}

/** An absence: the whole day's, or a worked cell's for the rest of the day after its shifts. */
function AbsenceChip({ label, name }: { label: string; name?: string | null }) {
  return (
    <MaybeHint content={name && name !== label ? name : null}>
      <span
        style={{
          display: "inline-block",
          padding: "1px 6px",
          borderRadius: "var(--dg-radius-xs)",
          fontSize: "var(--dg-fs-caption)",
          fontWeight: 700,
          background: tintStripeCss("var(--dg-color-warning-bg)", "var(--dg-color-warning)"),
          color: "var(--dg-color-warning-text)",
        }}
      >
        {label}
      </span>
    </MaybeHint>
  );
}

export default function ReadOnlyScheduleView({
  orgId,
  payPeriodStartDate,
}: {
  orgId: string;
  payPeriodStartDate: string | null;
}) {
  const { resolvedTheme } = useTheme();
  const isDarkTheme = resolvedTheme === "dark";
  const [periodOffset, setPeriodOffset] = useState(0);

  const { startDate, endDate } = useMemo(() => {
    const baseStart = getScheduleStartForSpan({
      date: new Date(),
      span: 2,
      payPeriodStartDate,
    });
    const start = addDays(baseStart, periodOffset * 14);
    const end = addDays(start, 13);
    return {
      startDate: formatDateKey(start),
      endDate: formatDateKey(end),
    };
  }, [payPeriodStartDate, periodOffset]);

  const scheduleQuery = useQuery({
    queryKey: queryKeys.gridmaster.orgSchedule(orgId, startDate, endDate),
    queryFn: () => fetchGridmasterReadOnlySchedule({ orgId, startDate, endDate }),
    staleTime: 30_000,
  });
  const shifts = scheduleQuery.data?.shifts ?? [];
  const error = scheduleQuery.error
    ? formatClientErrorMessage(scheduleQuery.error, "We couldn't load this schedule right now.")
    : null;

  // Group by date
  const byDate = useMemo(() => {
    const map = new Map<string, ShiftRow[]>();
    for (const s of shifts) {
      const existing = map.get(s.date) ?? [];
      existing.push(s);
      map.set(s.date, existing);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [shifts]);

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 16,
        }}
      >
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <Button
            className="dg-btn dg-btn-secondary"
            style={{ fontSize: "var(--dg-fs-caption)", padding: "4px 10px" }}
            onClick={() => setPeriodOffset((current) => current - 1)}
          >
            Previous
          </Button>
          <Button
            className="dg-btn dg-btn-secondary"
            style={{ fontSize: "var(--dg-fs-caption)", padding: "4px 10px" }}
            onClick={() => setPeriodOffset(0)}
          >
            Current period
          </Button>
          <Button
            className="dg-btn dg-btn-secondary"
            style={{ fontSize: "var(--dg-fs-caption)", padding: "4px 10px" }}
            onClick={() => setPeriodOffset((current) => current + 1)}
          >
            Next
          </Button>
        </div>
        <span style={{ fontSize: "var(--dg-fs-caption)", color: "var(--dg-color-text-muted)" }}>
          {formatDate(startDate)} - {formatDate(endDate)} ({shifts.length} shifts)
        </span>
      </div>

      {error && (
        <Banner tone="danger" className="mb-4">
          {error}
        </Banner>
      )}

      {scheduleQuery.isLoading ? (
        <div
          style={{
            padding: 32,
            textAlign: "center",
            color: "var(--dg-color-text-muted)",
            fontSize: "var(--dg-fs-label)",
          }}
        >
          Loading schedule
        </div>
      ) : shifts.length === 0 ? (
        <EmptyState title="No shifts found" />
      ) : (
        byDate.map(([date, rows]) => (
          <div key={date} style={{ ...sectionStyle, marginBottom: 12 }}>
            <div
              style={{
                padding: "8px 14px",
                fontSize: "var(--dg-fs-label)",
                fontWeight: 700,
                color: "var(--dg-color-text-primary)",
                borderBottom: "1px solid var(--dg-color-border-light)",
                background: "var(--dg-color-bg-secondary)",
              }}
            >
              {formatDate(date)}
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={gmTableStyle}>
                <thead>
                  <tr>
                    <th style={gmHeaderStyle("Employee")}>Employee</th>
                    <th style={gmHeaderStyle("Shift")}>Shift</th>
                    <th style={gmHeaderStyle("Schedule area")}>Schedule area</th>
                    <th style={gmHeaderStyle("Status")}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.empId}-${i}`}>
                      <td style={{ ...gmTdStyle, fontWeight: 600 }}>{r.empName}</td>
                      <td style={gmTdStyle}>
                        {r.assignmentDetails.length > 0 ? (
                          <span style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
                            {r.assignmentDetails.map((assignment) => (
                              <MaybeHint
                                key={assignment.id}
                                content={[
                                  assignment.name,
                                  assignment.coverageStatus
                                    ? `Coverage ${assignment.coverageStatus.actual}/${assignment.coverageStatus.required}`
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              >
                                <span
                                  style={{
                                    display: "inline-block",
                                    padding: "1px 6px",
                                    borderRadius: "var(--dg-radius-xs)",
                                    fontSize: "var(--dg-fs-caption)",
                                    fontWeight: 700,
                                    border: "1px solid",
                                    ...getAssignmentStyle(assignment, isDarkTheme),
                                  }}
                                >
                                  {assignment.label}
                                </span>
                              </MaybeHint>
                            ))}
                            {r.absenceLabel && (
                              <AbsenceChip label={r.absenceLabel} name={r.absenceName} />
                            )}
                          </span>
                        ) : r.absenceLabel ? (
                          <AbsenceChip label={r.absenceLabel} name={r.absenceName} />
                        ) : (
                          <span style={{ color: "var(--dg-color-text-faint)" }}>-</span>
                        )}
                      </td>
                      <td
                        style={{
                          ...gmTdStyle,
                          fontSize: "var(--dg-fs-caption)",
                          color: "var(--dg-color-text-muted)",
                        }}
                      >
                        {/* Each shift's own focus area: someone can work another area's shift. */}
                        {[
                          ...new Set(
                            r.assignmentDetails
                              .map((assignment) => assignment.focusAreaName)
                              .filter(Boolean),
                          ),
                        ].join(", ") ||
                          r.focusAreaName ||
                          "-"}
                      </td>
                      <td style={gmTdStyle}>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          {r.isDraft ? (
                            <span
                              style={{
                                fontSize: "var(--dg-fs-footnote)",
                                fontWeight: 600,
                                color: "var(--dg-color-warning-text)",
                                background: "var(--dg-color-warning-bg)",
                                padding: "1px 6px",
                                borderRadius: "var(--dg-radius-xs)",
                              }}
                            >
                              Draft
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: "var(--dg-fs-footnote)",
                                fontWeight: 600,
                                color: "var(--dg-color-success-text)",
                                background: "var(--dg-color-success-bg)",
                                padding: "1px 6px",
                                borderRadius: "var(--dg-radius-xs)",
                              }}
                            >
                              Published
                            </span>
                          )}
                          {r.requestIndicators.map((request) => (
                            <MaybeHint key={request.id} content={formatRequestIndicator(request)}>
                              <span
                                style={{
                                  fontSize: "var(--dg-fs-footnote)",
                                  fontWeight: 600,
                                  color: "var(--dg-color-today-text)",
                                  background: "var(--dg-color-today-bg)",
                                  padding: "1px 6px",
                                  borderRadius: "var(--dg-radius-xs)",
                                }}
                              >
                                {formatShiftRequestTypeLabel(request.type)}
                              </span>
                            </MaybeHint>
                          ))}
                          {r.assignmentDetails.some(
                            (assignment) =>
                              assignment.coverageStatus && !assignment.coverageStatus.isMet,
                          ) && (
                            <Hint content={coverageShortHint(r.assignmentDetails).map(hint)}>
                              <span
                                style={{
                                  fontSize: "var(--dg-fs-footnote)",
                                  fontWeight: 600,
                                  color: "var(--dg-color-danger-text)",
                                  background: "var(--dg-color-danger-bg)",
                                  padding: "1px 6px",
                                  borderRadius: "var(--dg-radius-xs)",
                                }}
                              >
                                Coverage
                              </span>
                            </Hint>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
