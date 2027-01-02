import type { ShiftRequestStep } from "./shift-request-history";
import { possessive } from "./shift-request-copy";

/**
 * Account requests: someone asking a manager to change their name or to delete
 * their account. Both apps read them here, so a request says the same thing on
 * every surface.
 */
export interface PeopleRequestLike {
  type: "profile_update" | "account_deletion";
  status: "pending" | "approved" | "rejected" | "cancelled";
  requesterUserId: string | null;
  requesterName: string;
  requestedChanges: {
    firstName?: string;
    lastName?: string;
    employmentType?: unknown;
    certificationId?: unknown;
    focusAreaIds?: unknown;
    roleIds?: unknown;
    departmentIds?: unknown;
  };
  currentValues: Record<string, unknown>;
  requestNote: string;
  resolverUserId: string | null;
  resolverName?: string | null;
  resolvedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PeopleRequestViewer {
  userId: string | null;
  canManageEmployees: boolean;
  /** A Super Admin or the platform: only they decide an account deletion. */
  isSuperAdmin: boolean;
}

export type PeopleRequestAnswer = "approve" | "reject";

/** The full name a request asks for, or null when it doesn't change the name. */
export function requestedFullName(
  request: Pick<PeopleRequestLike, "requestedChanges" | "currentValues">,
): string | null {
  const { firstName, lastName } = request.requestedChanges;
  if (firstName === undefined && lastName === undefined) return null;
  const current = (key: "firstName" | "lastName") => {
    const value = request.currentValues[key];
    return typeof value === "string" ? value : "";
  };
  const name = `${firstName ?? current("firstName")} ${lastName ?? current("lastName")}`;
  return name.replace(/\s+/g, " ").trim() || null;
}

const isDeletion = (request: Pick<PeopleRequestLike, "type">) =>
  request.type === "account_deletion";

function changesOnlyName(request: Pick<PeopleRequestLike, "requestedChanges">): boolean {
  return Object.entries(request.requestedChanges).every(
    ([key, value]) => value === undefined || key === "firstName" || key === "lastName",
  );
}

/** "name change", "account deletion"; "profile change" for anything else it asks for. */
export function peopleRequestNoun(request: PeopleRequestLike): string {
  if (isDeletion(request)) return "account deletion";
  return changesOnlyName(request) && requestedFullName(request) ? "name change" : "profile change";
}

const OTHER_CHANGES = {
  employmentType: "employment type",
  certificationId: "certification",
  focusAreaIds: "schedule areas",
  roleIds: "roles",
  departmentIds: "departments",
} as const;

function joinWords(words: readonly string[]): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** What it asks to change, with nothing left out: "name to Ana Ruiz and roles". */
function changedThings(request: PeopleRequestLike, theirs = ""): string {
  const name = requestedFullName(request);
  const others = (Object.keys(OTHER_CHANGES) as (keyof typeof OTHER_CHANGES)[])
    .filter((key) => request.requestedChanges[key] !== undefined)
    .map((key) => OTHER_CHANGES[key]);
  const things = joinWords([...(name ? [`name to ${name}`] : []), ...others]);
  return `${theirs}${things || "profile"}`;
}

type NamedReference = { id: number; name: string };

/** The organization's own names for what a request can point at. */
export interface PeopleRequestReferences {
  certifications: readonly NamedReference[];
  focusAreas: readonly NamedReference[];
  roles: readonly NamedReference[];
  departments: readonly NamedReference[];
}

/** Everything it asks for besides a name, spelled out: "Certification", "RN". */
export function describePeopleRequestChanges(
  request: Pick<PeopleRequestLike, "requestedChanges">,
  references: PeopleRequestReferences,
): { label: string; value: string }[] {
  const { employmentType, certificationId, focusAreaIds, roleIds, departmentIds } =
    request.requestedChanges;
  const nameOf = (id: unknown, items: readonly NamedReference[]) =>
    items.find((item) => item.id === id)?.name ?? "No longer in use";
  const namesOf = (ids: unknown, items: readonly NamedReference[]) =>
    Array.isArray(ids) && ids.length > 0 ? ids.map((id) => nameOf(id, items)).join(", ") : "None";
  const changes = [
    employmentType !== undefined && {
      label: "Employment type",
      value: employmentType === "part_time" ? "Part-time" : "Full-time",
    },
    certificationId !== undefined && {
      label: "Certification",
      value: certificationId === null ? "None" : nameOf(certificationId, references.certifications),
    },
    focusAreaIds !== undefined && {
      label: "Schedule areas",
      value: namesOf(focusAreaIds, references.focusAreas),
    },
    roleIds !== undefined && { label: "Roles", value: namesOf(roleIds, references.roles) },
    departmentIds !== undefined && {
      label: "Departments",
      value: namesOf(departmentIds, references.departments),
    },
  ];
  return changes.filter((change) => change !== false);
}

/** Whether its one line leaves something out, so it is opened before it is approved. */
export function peopleRequestNeedsReading(
  request: Pick<PeopleRequestLike, "type" | "requestedChanges">,
): boolean {
  return isDeletion(request) || !changesOnlyName(request);
}

/** What it asks for, as a row or a card says it: "Change name to Ana Ruiz". */
export function describePeopleRequestAsk(request: PeopleRequestLike): string {
  return isDeletion(request) ? "Delete their account" : `Change ${changedThings(request)}`;
}

/** The same after a name: "Ana Diaz" then "asked to change their name to Ana Ruiz". */
export function describePeopleRequestSentence(request: PeopleRequestLike): string {
  return isDeletion(request)
    ? "asked to delete their account"
    : `asked to change ${changedThings(request, "their ")}`;
}

/** What came of an answered request: what changed, or what was only asked. */
export function describePastPeopleRequest(request: PeopleRequestLike): string {
  const approved = request.status === "approved";
  if (isDeletion(request)) return approved ? "Account deleted" : "Asked to delete their account";
  const name = requestedFullName(request);
  if (approved) {
    return name && changesOnlyName(request)
      ? `Name changed to ${name}`
      : `Changed ${changedThings(request)}`;
  }
  return `Asked to change ${changedThings(request)}`;
}

export const PEOPLE_REQUEST_OUTCOMES: Record<PeopleRequestLike["status"], string> = {
  pending: "Waiting",
  approved: "Approved",
  rejected: "Declined",
  cancelled: "Canceled",
};

/** Whether this person may answer it: never their own, and a deletion only as a Super Admin. */
export function canAnswerPeopleRequest(
  request: Pick<PeopleRequestLike, "type" | "status" | "requesterUserId">,
  viewer: PeopleRequestViewer,
): boolean {
  if (request.status !== "pending") return false;
  if (viewer.userId !== null && request.requesterUserId === viewer.userId) return false;
  return isDeletion(request)
    ? viewer.isSuperAdmin
    : viewer.isSuperAdmin || viewer.canManageEmployees;
}

/** The requests waiting on this person, the longest waiting first. */
export function peopleRequestsWaitingOn<
  T extends Pick<PeopleRequestLike, "type" | "status" | "requesterUserId" | "createdAt">,
>(requests: readonly T[], viewer: PeopleRequestViewer): T[] {
  return requests
    .filter((request) => canAnswerPeopleRequest(request, viewer))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

// Notes the apps once wrote themselves on every account deletion.
const APP_WRITTEN_NOTE = /^Account deletion requested from (self|mobile) profile\.$/;

/** The person's own words, or null when they left none. */
export function peopleRequestNote(request: Pick<PeopleRequestLike, "requestNote">): string | null {
  const note = request.requestNote.trim();
  return note && !APP_WRITTEN_NOTE.test(note) ? note : null;
}

/** The first name of who asked, for "Ana's note" and "Note to Ana". */
export function peopleRequestFirstName(request: Pick<PeopleRequestLike, "requesterName">): string {
  return request.requesterName.trim().split(/\s+/)[0] || "them";
}

/** When it was answered or taken back; a waiting request, when it was asked. */
export function peopleRequestSettledAt(request: PeopleRequestLike): string {
  if (request.status === "pending") return request.createdAt;
  return (
    (request.status === "cancelled" ? request.cancelledAt : request.resolvedAt) ?? request.updatedAt
  );
}

const DELETION_EFFECT =
  "They're removed from your organization, and this can't be undone. If they also use this account with another organization, the account stays and they're offboarded only from yours.";

/** What approving an account deletion does, told before anyone answers it. */
export function describeDeletionConsequence(request: Pick<PeopleRequestLike, "requesterName">): {
  title: string;
  message: string;
} {
  const whose = request.requesterName ? possessive(peopleRequestFirstName(request)) : "their";
  return { title: `Approving deletes ${whose} account`, message: DELETION_EFFECT };
}

export interface PeopleRequestConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
  destructive: boolean;
}

/** The last question before an answer, and what each answer does. */
export function describePeopleRequestConfirmation(
  request: PeopleRequestLike,
  answer: PeopleRequestAnswer,
): PeopleRequestConfirmation {
  const whose = request.requesterName ? possessive(request.requesterName) : "their";
  const noun = peopleRequestNoun(request);
  if (answer === "reject") {
    const name = [request.currentValues.firstName, request.currentValues.lastName]
      .filter((part): part is string => typeof part === "string" && part !== "")
      .join(" ");
    return {
      title: `Decline ${whose} ${noun}?`,
      message: isDeletion(request)
        ? "Their account stays as it is."
        : noun === "name change" && name
          ? `Their name stays ${name}.`
          : "Their profile stays as it is.",
      confirmLabel: "Decline",
      destructive: false,
    };
  }
  if (isDeletion(request)) {
    return {
      title: `Delete ${whose} account?`,
      message: DELETION_EFFECT,
      confirmLabel: "Delete account",
      destructive: true,
    };
  }
  const name = requestedFullName(request);
  return {
    title: `Approve ${whose} ${noun}?`,
    message:
      noun === "name change" && name
        ? `Their name changes to ${name} right away.`
        : `This changes their ${changedThings(request)} right away.`,
    confirmLabel: "Approve",
    destructive: false,
  };
}

/** "Dec 29, 4:12 PM" where the organization is; another year's day names its year. */
export function formatPeopleRequestMoment(
  value: string,
  timeZone: string | null | undefined,
  now: Date = new Date(),
): string {
  const at = new Date(value);
  const zone = timeZone ? { timeZone } : {};
  const yearOf = (date: Date) =>
    new Intl.DateTimeFormat("en-US", { year: "numeric", ...zone }).format(date);
  const day = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(yearOf(at) === yearOf(now) ? {} : { year: "numeric" }),
    ...zone,
  }).format(at);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    ...zone,
  }).format(at);
  return `${day}, ${time}`;
}

/** Who asked and who answered, each with when, oldest first. */
export function describePeopleRequestSteps(
  request: PeopleRequestLike,
  viewerUserId: string | null,
  timeZone: string | null | undefined,
  now?: Date,
): ShiftRequestStep[] {
  const isViewer = (userId: string | null) => viewerUserId !== null && userId === viewerUserId;
  const asker = isViewer(request.requesterUserId) ? "You" : request.requesterName || "They";
  const when = (value: string) => formatPeopleRequestMoment(value, timeZone, now);
  const steps: ShiftRequestStep[] = [
    { title: `${asker} asked`, when: when(request.createdAt), changedShifts: false },
  ];
  if (request.status === "pending") return steps;
  const verb = request.status === "approved" ? "approved" : "declined";
  const resolver = isViewer(request.resolverUserId) ? "You" : request.resolverName;
  steps.push({
    title:
      request.status === "cancelled"
        ? `${asker} canceled it`
        : resolver
          ? `${resolver} ${verb} it`
          : PEOPLE_REQUEST_OUTCOMES[request.status],
    when: when(peopleRequestSettledAt(request)),
    changedShifts: request.status === "approved",
  });
  return steps;
}

/** The request itself on the web, over the People directory; the app maps it to its own page. */
export function peopleRequestHref(requestId: string): string {
  return `/people?section=requests&requestId=${requestId}`;
}

/** The organization's calendar day a moment falls on, as an ISO date. */
export function peopleRequestDay(
  value: string | Date,
  timeZone: string | null | undefined,
): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(value));
}

/** "today", "yesterday", or its day: "Dec 26". */
export function describePeopleRequestDay(
  value: string,
  timeZone: string | null | undefined,
  now: Date = new Date(),
): string {
  const day = peopleRequestDay(value, timeZone);
  const daysAgo = (Date.parse(peopleRequestDay(now, timeZone)) - Date.parse(day)) / 86_400_000;
  if (daysAgo === 0) return "today";
  if (daysAgo === 1) return "yesterday";
  return formatPeopleRequestMoment(value, timeZone, now).replace(/, [^,]*$/, "");
}
