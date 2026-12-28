import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { EmailDeliveryEvent, EmailDeliveryStatus } from "@/lib/email-deliveries";

const TOLERANCE_SECONDS = 5 * 60;

/**
 * Whether Resend signed this body, by the Svix scheme it uses: HMAC-SHA256 of
 * `id.timestamp.body`, keyed with the base64 part of the secret. The header may
 * hold several signatures while a secret is being replaced.
 */
export function isSignedByResend(
  body: string,
  headers: Pick<Headers, "get">,
  secret: string,
  now = Date.now(),
): boolean {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  const signatures = headers.get("svix-signature");
  if (!id || !timestamp || !signatures) return false;
  const age = Math.abs(now / 1000 - Number(timestamp));
  if (!(age <= TOLERANCE_SECONDS)) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();
  return signatures.split(" ").some((entry) => {
    const [version, signature] = entry.split(",");
    if (version !== "v1" || !signature) return false;
    const received = Buffer.from(signature, "base64");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

const STATUS_OF: Record<string, EmailDeliveryStatus> = {
  "email.sent": "sent",
  "email.delivery_delayed": "delayed",
  "email.delivered": "delivered",
  "email.failed": "failed",
  "email.bounced": "bounced",
  "email.suppressed": "blocked",
  "email.complained": "complained",
};

const eventSchema = z.object({
  type: z.string(),
  created_at: z.string(),
  data: z.object({
    created_at: z.string(),
    email_id: z.string().min(1),
    from: z.string(),
    to: z.array(z.string()).min(1),
    subject: z.string(),
    bounce: z.object({ message: z.string().nullish() }).nullish(),
    failed: z.object({ reason: z.string().nullish() }).nullish(),
    suppressed: z.object({ message: z.string().nullish() }).nullish(),
  }),
});

const isoTime = (value: string): string | null => {
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
};

/** What an event says about an email of ours, or null when it says nothing we keep. */
export function readResendEvent(payload: unknown): EmailDeliveryEvent | null {
  const parsed = eventSchema.safeParse(payload);
  if (!parsed.success) return null;
  const { type, created_at, data } = parsed.data;
  const status = STATUS_OF[type];
  const statusAt = isoTime(created_at);
  const sentAt = isoTime(data.created_at);
  // The provider account may send for more than this app.
  if (!status || !statusAt || !sentAt || !/@dubgrid\.com>?$/i.test(data.from.trim())) return null;
  return {
    providerId: data.email_id,
    recipient: data.to[0]!,
    subject: data.subject,
    status,
    statusAt,
    sentAt,
    problem: data.bounce?.message ?? data.failed?.reason ?? data.suppressed?.message ?? null,
  };
}
