/** What a message across the top of the web app may say and who can be shown it. */

export const MESSAGE_LIMIT = 280;

export type MessageAudience = "everyone" | "managers" | "super_admins";

export const MESSAGE_AUDIENCES: Record<MessageAudience, string> = {
  everyone: "Everyone",
  managers: "Managers",
  super_admins: "Super Admins",
};

/** A message as the people it was sent to get it. */
export interface ShownMessage {
  id: string;
  body: string;
}

export interface MessageInput {
  body: string;
  audience: MessageAudience;
  /** Null for every organization. */
  orgIds: string[] | null;
  endsAt: string;
}

export interface PlatformMessage extends Omit<MessageInput, "orgIds"> {
  id: string;
  /** Null when it went to every organization. */
  organizations: { id: string; name: string }[] | null;
  sentBy: { id: string; name: string };
  sentAt: string;
  stoppedAt: string | null;
}

/** The audiences someone belongs to, by their access role in the organization. */
export function audiencesOf(orgRole: unknown): MessageAudience[] {
  if (orgRole === "super_admin") return ["everyone", "managers", "super_admins"];
  if (orgRole === "admin") return ["everyone", "managers"];
  return ["everyone"];
}

export function isShowing(
  message: Pick<PlatformMessage, "endsAt" | "stoppedAt">,
  now = Date.now(),
): boolean {
  return message.stoppedAt === null && Date.parse(message.endsAt) > now;
}
