import type { PlatformStaffRole } from "@dubgrid/authz";
import { formatClientLabel } from "@/lib/client-facing";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import type { GridmasterOverview } from "@/types";
import type { BillingProblem } from "./billing-problems";
import { plural } from "./labels";
import type { PortalPlace } from "./navigation";

export interface HomeTask {
  id: string;
  title: string;
  detail: string;
  urgent: boolean;
  /** Whose job it is, when someone on the team has it. */
  role: PlatformStaffRole;
  open: { label: string; place: PortalPlace };
}

/** Everything the platform needs someone to do, most pressing first. */
export function homeTasks({
  overview,
  billing,
  down,
}: {
  overview: GridmasterOverview | undefined;
  billing: BillingProblem[];
  /** What the health check says is not responding. */
  down: string[];
}): HomeTask[] {
  const tasks: HomeTask[] = down.map((name) => ({
    id: `down-${name}`,
    title: `${name} is not responding`,
    detail: "Parts of DubGrid may not work until it does.",
    urgent: true,
    role: "engineering",
    open: { label: "Open health", place: { page: "platform" } },
  }));
  for (const problem of billing) {
    tasks.push({
      id: `billing-${problem.org.orgId}-${problem.title}`,
      title: problem.title,
      detail: problem.detail,
      urgent: problem.urgent,
      role: "billing",
      open: {
        label: "Open billing",
        place: { page: "organization", orgId: problem.org.orgId, tab: "billing" },
      },
    });
  }
  for (const org of overview?.orgRisk.riskiestOrganizations ?? []) {
    if (org.status !== "active" || org.setup.isComplete) continue;
    tasks.push({
      id: `setup-${org.orgId}`,
      title: `${org.orgName} is not fully set up`,
      detail: `Missing ${org.setup.missing.map((item) => formatClientLabel(item).toLowerCase()).join(", ")}.`,
      urgent: false,
      role: "operations",
      open: {
        label: "Open organization",
        place: { page: "organization", orgId: org.orgId, tab: "configuration" },
      },
    });
  }
  const retention = overview?.complianceAlerts.dataRetentionRiskCount ?? 0;
  if (retention > 0) {
    tasks.push({
      id: "retention",
      title: `${plural(retention, "organization")} ${retention === 1 ? "keeps" : "keep"} data past the limit`,
      detail: "The limit is 365 days.",
      urgent: false,
      role: "security",
      open: { label: "Open compliance", place: { page: "security", tab: "compliance" } },
    });
  }
  return tasks.sort((left, right) => Number(right.urgent) - Number(left.urgent));
}

/** The people who can take a task: active members who hold the task's role. */
export function holdersOf(role: PlatformStaffRole, team: PlatformTeamMember[]) {
  return team.filter((member) => member.access.includes(role) && !member.deactivatedAt);
}
