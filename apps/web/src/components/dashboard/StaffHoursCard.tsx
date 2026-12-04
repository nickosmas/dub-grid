"use client";

import { getAvatarTone, getAvatarTypography, resolveAvatarSeed } from "@dubgrid/design-tokens";
import Link from "next/link";
import { useTheme } from "next-themes";
import type { EmployeeHours } from "@/lib/dashboard-stats";
import { getEmployeeDisplayName, getInitials } from "@/lib/utils";
import type { Employee, FocusArea } from "@/types";
import ExpandButton from "./ExpandButton";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState } from "@/components/EmptyState";

interface StaffHoursCardProps {
  employeeHours: EmployeeHours[];
  employees: Employee[];
  focusAreas: FocusArea[];
  /** Whether names link to the full /people/[id] details page. Mirrors the
   * People table: only staff managers can navigate. */
  canNavigateToDetailsPage: boolean;
  otThreshold?: number;
  maxVisible?: number;
  heading?: string;
  subtitle?: string;
  emptyMessage?: string;
  onExpand?: () => void;
}

export default function StaffHoursCard({
  employeeHours,
  employees,
  focusAreas,
  canNavigateToDetailsPage,
  otThreshold = 40,
  maxVisible = 5,
  heading = "Staff hours",
  subtitle,
  emptyMessage = "No shifts scheduled",
  onExpand,
}: StaffHoursCardProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const empMap = new Map(employees.map((e) => [e.id, e]));
  const faMap = new Map(focusAreas.map((fa) => [fa.id, fa]));

  // Sort: OT first (desc), then by hours (desc)
  const sorted = [...employeeHours]
    .filter((h) => h.totalHours > 0)
    .sort((a, b) => {
      if (a.isOvertime !== b.isOvertime) return a.isOvertime ? -1 : 1;
      return b.totalHours - a.totalHours;
    });
  const visible = sorted.slice(0, maxVisible);
  const remainingCount = Math.max(0, sorted.length - visible.length);

  return (
    <div className="dg-card" style={{ display: "flex", flexDirection: "column" }}>
      <div className="dg-card-header">
        <div>
          <div className="dg-card-title">{heading}</div>
          <div className="dg-card-subtitle">{subtitle ?? `This week · ${otThreshold}h limit`}</div>
        </div>
        {onExpand && visible.length > 0 && (
          <ExpandButton onClick={onExpand} label="Expand staff hours" />
        )}
      </div>

      {visible.length === 0 ? (
        <div className="dg-card-body" style={{ display: "flex", flex: 1 }}>
          <EmptyState title={emptyMessage} size="inline" style={{ flex: 1 }} />
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column" }}>
          {visible.map((h) => {
            const emp = empMap.get(h.empId);
            if (!emp) return null;
            const faId = emp.focusAreaIds[0];
            const fa = faId != null ? faMap.get(faId) : undefined;
            const avatarTone = getAvatarTone(resolveAvatarSeed(emp), isDark, emp.avatarColor);
            const initials = getInitials(getEmployeeDisplayName(emp));

            const row = (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "14px 16px",
                  borderBottom: "1px solid var(--dg-color-border-light)",
                  margin: "0 16px",
                }}
              >
                <Avatar>
                  <AvatarFallback
                    style={{
                      ...getAvatarTypography(32),
                      background: avatarTone.backgroundColor,
                      color: avatarTone.textColor,
                      border: `1px solid ${avatarTone.borderColor}`,
                    }}
                  >
                    {initials}
                  </AvatarFallback>
                </Avatar>

                {/* Info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--dg-color-text-primary)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {emp.firstName.charAt(0)}. {emp.lastName}
                  </div>
                  <div
                    style={{
                      fontSize: "var(--dg-type-metadata-size)",
                      color: "var(--dg-color-text-subtle)",
                    }}
                  >
                    {fa?.name ?? ""}
                  </div>
                </div>

                {/* Hours */}
                <div style={{ textAlign: "right" }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      fontFamily: "var(--font-dm-mono), 'DM Mono', monospace",
                      color: h.isOvertime
                        ? "var(--dg-color-danger)"
                        : "var(--dg-color-text-secondary)",
                    }}
                  >
                    {h.totalHours}h
                  </div>
                  <div
                    style={{
                      fontSize: "var(--dg-type-metadata-size)",
                      color: h.isOvertime
                        ? "var(--dg-color-danger)"
                        : "var(--dg-color-text-subtle)",
                    }}
                  >
                    {h.isOvertime ? `+${h.overtimeHours}h OT` : `of ${otThreshold}h`}
                  </div>
                </div>
              </div>
            );

            return canNavigateToDetailsPage ? (
              <Link
                key={h.empId}
                href={`/people/${emp.id}`}
                style={{
                  display: "block",
                  textDecoration: "none",
                  color: "inherit",
                }}
              >
                {row}
              </Link>
            ) : (
              <div key={h.empId}>{row}</div>
            );
          })}
          {remainingCount > 0 && (
            <div
              style={{
                padding: "10px 16px 16px",
                margin: "0 16px",
                fontSize: "var(--dg-type-metadata-size)",
                fontWeight: 600,
                color: "var(--dg-color-text-subtle)",
              }}
            >
              {remainingCount} more
            </div>
          )}
        </div>
      )}
    </div>
  );
}
