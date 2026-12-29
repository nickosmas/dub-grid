import type { PlatformStaffRole } from "@dubgrid/authz";
import { daysUntilDue, describeDue, type DataRequest } from "@/features/gridmaster/data-requests";
import type { PlatformTeamMember } from "@/features/gridmaster/team";
import type { GridmasterOrgHealthSummary } from "@/types";
import type { BillingProblem } from "./billing-problems";
import { missingSetup, plural, todayIso } from "./labels";
import type { PortalPlace } from "./navigation";

const DATA_REQUEST_URGENT_DAYS = 7;

export interface HomeTask {
  id: string;
  title: string;
  detail: string;
  urgent: boolean;
  /** Whose job it is, when someone on the team has it. Null for an Owner's or Administrator's. */
  role: PlatformStaffRole | null;
  open: { label: string; place: PortalPlace };
}

/** Everything these facts say someone should do, most pressing first. */
export function homeTasks({
  organizations = [],
  overRetention = 0,
  billing = [],
  down = [],
  jobs = [],
  undeliveredInvitations = 0,
  dataRequests = [],
  today = todayIso(),
}: {
  organizations?: GridmasterOrgHealthSummary[];
  /** How many organizations keep data past the limit. */
  overRetention?: number;
  billing?: BillingProblem[];
  /** What the health check says is not responding. */
  down?: string[];
  /** Background jobs whose last run failed or never started. */
  jobs?: { label: string; problem: string }[];
  /** Open invitations whose email never arrived. */
  undeliveredInvitations?: number;
  /** Open requests for a copy of someone's data, or its deletion. */
  dataRequests?: Pick<DataRequest, "dueOn">[];
  today?: string;
}): HomeTask[] {
  const tasks: HomeTask[] = down.map((name) => ({
    id: `down-${name}`,
    title: `${name} is not responding`,
    detail: "Parts of DubGrid may not work until it does.",
    urgent: true,
    role: "engineering",
    open: { label: "Open health", place: { page: "platform" } },
  }));
  for (const job of jobs) {
    tasks.push({
      id: `job-${job.label}`,
      title: `${job.label} needs attention`,
      detail: job.problem,
      urgent: true,
      role: "engineering",
      open: { label: "Open jobs", place: { page: "platform" } },
    });
  }
  if (undeliveredInvitations > 0) {
    tasks.push({
      id: "undelivered-invitations",
      title: `${plural(undeliveredInvitations, "invitation")} didn't arrive`,
      detail: "The email bounced or was blocked. Check the address, then send it again.",
      urgent: true,
      role: "support",
      open: { label: "Open emails", place: { page: "emails", view: "not-delivered" } },
    });
  }
  if (dataRequests.length > 0) {
    const soonest = dataRequests.map(({ dueOn }) => dueOn).sort()[0]!;
    tasks.push({
      id: "data-requests",
      title: `${plural(dataRequests.length, "data request")} to answer`,
      detail:
        dataRequests.length === 1
          ? `${describeDue(soonest, today)}.`
          : `The first: ${describeDue(soonest, today).toLowerCase()}.`,
      urgent: daysUntilDue(soonest, today) <= DATA_REQUEST_URGENT_DAYS,
      role: null,
      open: { label: "Open compliance", place: { page: "compliance" } },
    });
  }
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
  for (const org of organizations) {
    if (org.status !== "active" || org.setup.isComplete) continue;
    tasks.push({
      id: `setup-${org.orgId}`,
      title: `${org.orgName} is not fully set up`,
      detail: `${missingSetup(org.setup)}.`,
      urgent: false,
      role: "operations",
      open: {
        label: "Open organization",
        place: { page: "organization", orgId: org.orgId, tab: "configuration" },
      },
    });
  }
  if (overRetention > 0) {
    tasks.push({
      id: "retention",
      title: `${plural(overRetention, "organization")} ${overRetention === 1 ? "keeps" : "keep"} data past the limit`,
      detail: "The limit is 365 days.",
      urgent: false,
      role: "security",
      open: { label: "Open compliance", place: { page: "compliance" } },
    });
  }
  return tasks.sort((left, right) => Number(right.urgent) - Number(left.urgent));
}

/** The people who can take a task: active members who hold the task's role. */
export function holdersOf(role: PlatformStaffRole, team: PlatformTeamMember[]) {
  return team.filter((member) => member.access.includes(role) && !member.deactivatedAt);
}
