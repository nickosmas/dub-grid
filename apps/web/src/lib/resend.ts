import { isFeatureEnabled } from "@/lib/feature-flags";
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
}: SendResendEmailInput): Promise<ResendApiResponse> {
  if (!(await isFeatureEnabled("resend_email"))) {
    // Matches an existing CLIENT_FRIENDLY_ERROR_PATTERNS entry
    // (packages/client-errors), so every caller that already routes errors
    // through formatClientErrorMessage gets a friendly message for free.
    throw new Error("Email service not configured: sending is disabled by a platform kill switch");
  }

  const send = () =>
    fetch("https://api.resend.com/emails", {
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
  const response = idempotencyKey
    ? await withDeliveryRetries(
        send,
        ({ value, error }) =>
          error !== undefined || (!!value && (value.status === 429 || value.status >= 500)),
      )
    : await send();

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend email failed (${response.status}): ${body}`);
  }

  return (await response.json().catch(() => ({}))) as ResendApiResponse;
}
