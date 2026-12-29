import { gmHeaderStyle, gmTableStyle } from "@/components/gridmaster/table-styles";
import { sectionBodyStyle, sectionHeaderStyle, sectionStyle } from "@/lib/styles";
import type {
  CoverageRequirement,
  Department,
  FocusArea,
  JobDefinition,
  ShiftCategory,
} from "@/types";
import { ADMINISTRATIVE_TEAM_LABELS } from "@dubgrid/domain";
import { coverageRows } from "./coverage-rows";

const CELL =
  "border-b border-[var(--dg-color-border-light)] px-3.5 py-2 text-[length:var(--dg-fs-label)]";

function NoneConfigured() {
  return (
    <span className="text-[length:var(--dg-fs-label)] text-[var(--dg-color-text-muted)]">
      None configured
    </span>
  );
}

function DepartmentPills({ title, departments }: { title: string; departments: Department[] }) {
  return (
    <div style={sectionStyle}>
      <div style={sectionHeaderStyle}>
        {title} ({departments.length})
      </div>
      <div style={sectionBodyStyle}>
        {departments.length === 0 ? (
          <NoneConfigured />
        ) : (
          <div className="flex flex-wrap gap-2">
            {departments.map((department) => (
              <span
                key={department.id}
                className="rounded-[var(--dg-radius-md)] bg-[var(--dg-color-bg-secondary)] px-3 py-1 text-[length:var(--dg-fs-caption)] font-semibold text-[var(--dg-color-text-secondary)]"
              >
                {department.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Departments and administrative teams, as Settings lists them. */
export function ConfigDepartments({
  departments,
  label,
}: {
  departments: Department[];
  label: string;
}) {
  const active = departments.filter((department) => !department.archivedAt);
  return (
    <>
      <DepartmentPills
        title={label}
        departments={active.filter(({ type }) => type === "scheduled")}
      />
      <DepartmentPills
        title={ADMINISTRATIVE_TEAM_LABELS.plural}
        departments={active.filter(({ type }) => type === "management")}
      />
    </>
  );
}

/** How many staff each area needs, by shift, job and day. */
export function ConfigCoverage({
  requirements,
  focusAreas,
  shifts,
  jobs,
}: {
  requirements: CoverageRequirement[];
  focusAreas: FocusArea[];
  shifts: ShiftCategory[];
  jobs: JobDefinition[];
}) {
  const nameIn = (list: { id: number; name: string }[], id: number | null, none: string) =>
    id === null ? none : (list.find((item) => item.id === id)?.name ?? "Removed");
  const rows = coverageRows(requirements);
  return (
    <div style={sectionStyle}>
      <div style={sectionHeaderStyle}>Coverage requirements ({rows.length})</div>
      <div style={{ ...sectionBodyStyle, padding: rows.length > 0 ? 0 : sectionBodyStyle.padding }}>
        {rows.length === 0 ? (
          <NoneConfigured />
        ) : (
          <div className="overflow-x-auto">
            <table style={gmTableStyle}>
              <thead>
                <tr>
                  {["Schedule area", "Shift", "Job", "Days", "Staff needed"].map((heading) => (
                    <th key={heading} style={gmHeaderStyle(heading)} className={CELL}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className={`${CELL} font-semibold`}>
                      {nameIn(focusAreas, row.focusAreaId, "")}
                    </td>
                    <td className={CELL}>{nameIn(shifts, row.shiftId, "No shift")}</td>
                    <td className={CELL}>{nameIn(jobs, row.jobId, "Any job")}</td>
                    <td className={CELL}>{row.days}</td>
                    <td className={`${CELL} dg-tabular-nums`}>{row.staff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
