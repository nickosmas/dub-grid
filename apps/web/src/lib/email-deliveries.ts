import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

export const EMAIL_DELIVERY_STATUSES = [
  "sent",
  "delayed",
  "delivered",
  "failed",
  "bounced",
  "blocked",
  "complained",
] as const;
export type EmailDeliveryStatus = (typeof EMAIL_DELIVERY_STATUSES)[number];

export interface EmailDeliveryEvent {
  /** The provider's id, or null when it refused the email. */
  providerId: string | null;
  recipient: string;
  subject: string;
  status: EmailDeliveryStatus;
  statusAt: string;
  sentAt: string;
  problem?: string | null;
  orgId?: string | null;
  invitationId?: string | null;
}

/** Moves an email's record forward. A repeated or late event changes nothing. */
export async function recordEmailDelivery(event: EmailDeliveryEvent): Promise<void> {
  const { error } = await getServiceClient().rpc("record_email_delivery", {
    p_provider_id: event.providerId,
    p_recipient: event.recipient,
    p_subject: event.subject,
    p_status: event.status,
    p_status_at: event.statusAt,
    p_sent_at: event.sentAt,
    p_problem: event.problem ?? null,
    p_org_id: event.orgId ?? null,
    p_invitation_id: event.invitationId ?? null,
  });
  if (error) throw error;
}

/** The same for a send, which must succeed or fail on its own whatever becomes of its record. */
export async function noteEmailSend(event: EmailDeliveryEvent): Promise<void> {
  try {
    await recordEmailDelivery(event);
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "email-delivery-record" } });
    logger.error({ error, providerId: event.providerId }, "Recording a sent email failed");
  }
}

/** Removes the records of what was sent to an address whose account is gone. */
export async function forgetEmailDeliveries(
  db: ReturnType<typeof getServiceClient>,
  email: string,
): Promise<{ error: unknown }> {
  return db.from("email_deliveries").delete().eq("recipient", email.toLowerCase());
}
