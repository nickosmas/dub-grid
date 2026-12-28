export type MobilePushPlatform = "ios" | "android";

export type MobilePushPayload = {
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

export type MobilePushToken = {
  expo_push_token: string;
};

export type MobileExpoPushMessage = {
  to: string;
  sound: "default";
  title: string;
  body: string;
  data: Record<string, unknown>;
};

export class MobilePushDeliveryError extends Error {
  readonly status: number | null;

  constructor(message: string, status?: number | null) {
    super(message);
    this.name = "MobilePushDeliveryError";
    this.status = status ?? null;
  }
}

const PUSH_ELIGIBLE_TYPES = new Set([
  // existing
  "schedule_published",
  // one alert per person per publish, every changed day (item 46e)
  "shift_change",
  // a publish that changed only the notes on their shifts
  "schedule_note_published",
  "shift_request_new",
  "shift_request_approved",
  "shift_request_rejected",
  "shift_request_expired",
  // schedule (recurring/series — touch a user's assignments directly)
  "recurring_shift_updated",
  "shift_series_updated",
  // membership — user is removed or has their role/perms changed
  "membership_removed",
  // employee — user's own status changes (archived/restored)
  "employee_status_changed",
  // org-level — critical org state
  "org_suspended",
  // billing — payment failures + trial deadlines are time-sensitive
  "billing_payment_failed",
  "billing_trial_ending_soon",
  "billing_trial_expired",
  "billing_access_locked",
  // security — always push so users notice quickly
  "security_email_changed",
  "security_password_changed",
  "security_mfa_changed",
  "security_new_device",
  "security_session_revoked",
]);

export function isPushEligibleNotificationType(type: string): boolean {
  return PUSH_ELIGIBLE_TYPES.has(type);
}

/**
 * Security alerts are about the sign-in, not one organization, so they go to
 * every device the account registered, whichever organization it registered
 * under, and even when the event has no organization at all.
 */
export function isAccountWidePushType(type: string): boolean {
  return type.startsWith("security_");
}

/** What Expo answers per message (a ticket) or per ticket later (a receipt). */
export type ExpoPushOutcome =
  | { status: "ok"; id?: string }
  | { status: "error"; message?: string; details?: { error?: string } };

export type MobilePushDeliveryResult = {
  /** Tickets to check for a receipt, each with the token it went to. */
  receipts: Array<{ ticketId: string; token: string }>;
  /** Tokens Expo says no longer reach a device. */
  unregisteredTokens: string[];
};

const NO_DELIVERY: MobilePushDeliveryResult = { receipts: [], unregisteredTokens: [] };

/** Expo answers 429 when sending too fast and 5xx when it is failing; both pass. */
export function isRetryablePushStatus(status: number | null | undefined): boolean {
  return status == null || status === 429 || status >= 500;
}

function isUnregistered(outcome: ExpoPushOutcome | undefined): boolean {
  return outcome?.status === "error" && outcome.details?.error === "DeviceNotRegistered";
}

/** Pairs Expo's tickets with the tokens they answer, in the order sent. */
export function readPushTickets(
  tokens: string[],
  tickets: ExpoPushOutcome[] | null | undefined,
): MobilePushDeliveryResult {
  const result: MobilePushDeliveryResult = { receipts: [], unregisteredTokens: [] };
  tokens.forEach((token, index) => {
    const ticket = tickets?.[index];
    if (ticket?.status === "ok" && ticket.id) {
      result.receipts.push({ ticketId: ticket.id, token });
    } else if (isUnregistered(ticket)) {
      result.unregisteredTokens.push(token);
    }
  });
  return result;
}

/** The tokens whose receipts say the device is gone, and the other errors. */
export function readPushReceipts(
  tickets: Array<{ ticketId: string; token: string }>,
  receipts: Record<string, ExpoPushOutcome | undefined>,
): { unregisteredTokens: string[]; errors: string[]; answeredTicketIds: string[] } {
  const unregistered = new Set<string>();
  const errors: string[] = [];
  const answered: string[] = [];
  for (const { ticketId, token } of tickets) {
    const receipt = receipts[ticketId];
    if (!receipt) continue;
    answered.push(ticketId);
    if (isUnregistered(receipt)) unregistered.add(token);
    else if (receipt.status === "error") {
      errors.push(receipt.details?.error ?? receipt.message ?? "unknown");
    }
  }
  return { unregisteredTokens: [...unregistered], errors, answeredTicketIds: answered };
}

export async function deliverMobilePushNotifications(
  input: {
    userId: string;
    orgId: string | null;
    payload: MobilePushPayload;
    accountWide?: boolean;
  },
  deps: {
    /** A null `orgId` reads the user's tokens across every organization. */
    fetchPushTokens: (input: {
      userId: string;
      orgId: string | null;
    }) => Promise<MobilePushToken[]>;
    sendMessages: (
      messages: MobileExpoPushMessage[],
    ) => Promise<{ ok: boolean; status?: number | null; tickets?: ExpoPushOutcome[] | null }>;
  },
): Promise<MobilePushDeliveryResult> {
  if (!input.accountWide && !input.orgId) {
    return NO_DELIVERY;
  }

  const rows = await deps.fetchPushTokens({
    userId: input.userId,
    orgId: input.accountWide ? null : input.orgId,
  });
  // Defensive: a token is unique today, but a repeat would mean a double alert.
  const tokens = [...new Set(rows.map((row) => row.expo_push_token))];
  if (tokens.length === 0) {
    return NO_DELIVERY;
  }

  const messages = tokens.map((token) => ({
    to: token,
    sound: "default" as const,
    title: input.payload.title,
    body: input.payload.body,
    data: input.payload.data ?? {},
  }));

  const result = await deps.sendMessages(messages);
  if (!result.ok) {
    throw new MobilePushDeliveryError("Expo push delivery failed", result.status);
  }
  return readPushTickets(tokens, result.tickets);
}
