import { getOrgRoleLabel } from "./org-roles";
import { formatShiftRequestStatusLabel } from "./requests";

/**
 * Copy for the dashboard "Recent activity" feed, shared by web and mobile so
 * a publish, a request, or a new member reads the same on both.
 */

export type PublishChangeKind = "new" | "modified" | "deleted";

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * One phrase for what a publish changed: "3 shifts added, 1 updated, 2 removed".
 * With no per-cell detail, falls back to the bare count the publish recorded.
 */
export function summarizePublishChanges(
  changes: ReadonlyArray<{ kind: PublishChangeKind }>,
  changeCount?: number,
): string {
  let added = 0;
  let updated = 0;
  let removed = 0;
  for (const change of changes) {
    if (change.kind === "new") added += 1;
    else if (change.kind === "modified") updated += 1;
    else removed += 1;
  }
  const counted: Array<[number, string]> = [
    [added, "added"] as [number, string],
    [updated, "updated"] as [number, string],
    [removed, "removed"] as [number, string],
  ].filter(([count]) => count > 0);
  if (counted.length === 0) {
    return changeCount && changeCount > 0 ? plural(changeCount, "change") : "No shift changes";
  }
  // The first phrase names the unit; the rest read as "1 updated, 2 removed".
  return counted
    .map(([count, verb], index) =>
      index === 0 ? `${plural(count, "shift")} ${verb}` : `${count} ${verb}`,
    )
    .join(", ");
}

export function describeShiftRequestActivity(input: {
  type: string;
  shiftName: string;
  /** Named because two focus areas can share a shift's name. */
  focusAreaName?: string | null;
  requesterName: string;
  status: string;
}): string {
  const status = formatShiftRequestStatusLabel(input.status);
  if (input.type === "pickup") {
    const shift = input.focusAreaName
      ? `${input.shiftName} · ${input.focusAreaName}`
      : input.shiftName;
    return `Pickup request · ${shift} · ${status}`;
  }
  if (input.type === "calloff") return `Call-off request · ${input.requesterName} · ${status}`;
  return `Swap request · ${input.requesterName} · ${status}`;
}

export function describeMemberSignupActivity(input: { email: string; role: string }): string {
  return `New member · ${input.email} · ${getOrgRoleLabel(input.role)}`;
}

/** Who is looking at the feed: their own publishes and requests say "You". */
export type ActivityViewer = { userId: string | null; empId: string | null } | null;

export type ActivityPublishSource = {
  /** Unique among publishes; the event id is `pub_<id>`. */
  id: string;
  publishedAt: string;
  publishedBy: string | null;
  /** Null when the organization hides who published, or the name is unknown. */
  publisherName: string | null;
  changes: ReadonlyArray<{ kind: PublishChangeKind }>;
  changeCount?: number;
  /** "May 11 to May 17", for a feed whose rows don't open the week. */
  rangeLabel?: string | null;
};

export type ActivityRequestSource = {
  id: string;
  type: string;
  status: string;
  createdAt: string;
  requesterEmpId?: string | null;
  requesterName: string;
  requesterPresentation?: {
    segments?: ReadonlyArray<{ shiftName?: string | null }> | null;
    shiftName?: string | null;
    label?: string | null;
    focusAreaName?: string | null;
  } | null;
  /** Used when the presentation names no shift. */
  requesterShiftLabel?: string | null;
};

export type ActivitySignupSource = {
  /** Unique among sign-ups; the event id is `signup_<id>`. */
  id: string;
  acceptedAt: string | null;
  email: string;
  role: string;
};

export type DashboardActivityEvent<
  P extends ActivityPublishSource = ActivityPublishSource,
  R extends ActivityRequestSource = ActivityRequestSource,
  S extends ActivitySignupSource = ActivitySignupSource,
> = { id: string; timestamp: string; description: string } & (
  | { type: "publish"; source: P }
  | { type: "request"; source: R }
  | { type: "user_signup"; source: S }
);

/** Every shift a request covers, by name: "Day Shift + Evening Shift". */
export function activityRequestShiftName(request: ActivityRequestSource): string {
  const presentation = request.requesterPresentation;
  const segmentNames = [
    ...new Set(
      (presentation?.segments ?? [])
        .map((segment) => segment.shiftName?.trim())
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  if (segmentNames.length > 0) return segmentNames.join(" + ");
  return (
    presentation?.shiftName?.trim() ||
    presentation?.label?.trim() ||
    request.requesterShiftLabel?.trim() ||
    ""
  );
}

export function describePublishActivity(
  publish: ActivityPublishSource,
  viewer: ActivityViewer,
): string {
  const publisher = !publish.publisherName
    ? "Schedule published"
    : viewer?.userId && publish.publishedBy === viewer.userId
      ? "You published the schedule"
      : `${publish.publisherName} published the schedule`;
  const range = publish.rangeLabel ? ` for ${publish.rangeLabel}` : "";
  return `${publisher}${range} · ${summarizePublishChanges(publish.changes, publish.changeCount)}`;
}

/**
 * The dashboard's "Recent activity", newest first: one row per publish, per
 * shift request and per accepted invitation. Web and mobile build their rows
 * from these events, so both list the same things in the same words.
 */
export function buildDashboardActivity<
  P extends ActivityPublishSource,
  R extends ActivityRequestSource,
  S extends ActivitySignupSource,
>(input: {
  publishes: ReadonlyArray<P>;
  requests: ReadonlyArray<R>;
  signups: ReadonlyArray<S>;
  viewer: ActivityViewer;
  maxItems: number;
}): Array<DashboardActivityEvent<P, R, S>> {
  const { viewer } = input;
  const events: Array<DashboardActivityEvent<P, R, S>> = [];

  for (const publish of input.publishes) {
    events.push({
      id: `pub_${publish.id}`,
      type: "publish",
      source: publish,
      timestamp: publish.publishedAt,
      description: describePublishActivity(publish, viewer),
    });
  }

  for (const request of input.requests) {
    events.push({
      id: `req_${request.id}`,
      type: "request",
      source: request,
      timestamp: request.createdAt,
      description: describeShiftRequestActivity({
        type: request.type,
        shiftName: activityRequestShiftName(request),
        focusAreaName: request.requesterPresentation?.focusAreaName ?? null,
        requesterName:
          viewer?.empId && request.requesterEmpId === viewer.empId ? "You" : request.requesterName,
        status: request.status,
      }),
    });
  }

  for (const signup of input.signups) {
    if (!signup.acceptedAt) continue;
    events.push({
      id: `signup_${signup.id}`,
      type: "user_signup",
      source: signup,
      timestamp: signup.acceptedAt,
      description: describeMemberSignupActivity({ email: signup.email, role: signup.role }),
    });
  }

  return events
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
    .slice(0, input.maxItems);
}
