import { noteEmailSend } from "@/lib/email-deliveries";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { withDeliveryRetries } from "@/lib/delivery-retry";

type ResendRecipient = string | string[];

type SendResendEmailInput = {
  apiKey: string;
  from: string;
  to: ResendRecipient;
  subject: string;
  html: string;
  replyTo?: ResendRecipient;
  /**
   * Lets a failed send be retried without a second email: Resend sends one
   * email per key. Without a key the send is tried once.
   */
  idempotencyKey?: string;
  /** The organization it is about, so the team finds it there. */
  orgId?: string | null;
  /** The invitation it carries, so one that bounced can be sent again. */
  invitationId?: string | null;
};

type ResendApiResponse = {
  id?: string;
};

export async function sendResendEmail({
  apiKey,
  from,
  to,
  subject,
  html,
  replyTo,
  idempotencyKey,
  orgId,
  invitationId,
}: SendResendEmailInput): Promise<ResendApiResponse> {
  if (!(await isFeatureEnabled("resend_email"))) {
    // Matches an existing CLIENT_FRIENDLY_ERROR_PATTERNS entry
    // (packages/client-errors), so every caller that already routes errors
    // through formatClientErrorMessage gets a friendly message for free.
    throw new Error("Email service not configured: sending is disabled by a platform kill switch");
  }

  const note = (status: "sent" | "failed", providerId: string | null, problem?: string) => {
    const now = new Date().toISOString();
    return noteEmailSend({
      providerId,
      recipient: Array.isArray(to) ? (to[0] ?? "") : to,
      subject,
      status,
      statusAt: now,
      sentAt: now,
      problem,
      orgId,
      invitationId,
    });
  };

  const send = () =>
    fetchWithTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to,
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
  let response: Response;
  try {
    response = idempotencyKey
      ? await withDeliveryRetries(
          send,
          ({ value, error }) =>
            error !== undefined || (!!value && (value.status === 429 || value.status >= 500)),
        )
      : await send();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await note("failed", null, `Couldn't reach Resend: ${reason}`);
    throw error;
  }

  if (!response.ok) {
    const body = await response.text();
    await note("failed", null, `Resend refused it (${response.status}): ${body}`);
    throw new Error(`Resend email failed (${response.status}): ${body}`);
  }

  const answer = (await response.json().catch(() => ({}))) as ResendApiResponse;
  if (answer.id) await note("sent", answer.id);
  return answer;
}
