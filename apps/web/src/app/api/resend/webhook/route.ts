import { NextRequest, NextResponse } from "next/server";
import { recordEmailDelivery } from "@/lib/email-deliveries";
import { serverEnv } from "@/lib/env.server";
import logger from "@/lib/logger";
import { isSignedByResend, readResendEvent } from "@/lib/resend-webhook";
import * as Sentry from "@/lib/sentry";

export const dynamic = "force-dynamic";

/** Resend says what became of each email. An answer other than 200 makes it try again. */
export async function POST(req: NextRequest) {
  const secret = serverEnv?.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });

  const body = await req.text();
  if (!isSignedByResend(body, req.headers, secret)) {
    logger.warn("Resend webhook signature verification failed");
    return NextResponse.json({ error: "Couldn't verify that request." }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Couldn't read that request." }, { status: 400 });
  }
  const event = readResendEvent(payload);
  if (!event) return NextResponse.json({ received: true, kept: false });

  try {
    await recordEmailDelivery(event);
    return NextResponse.json({ received: true, kept: true });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "resend-webhook" } });
    logger.error({ error, providerId: event.providerId }, "Resend webhook processing failed");
    return NextResponse.json({ error: "Couldn't record that event." }, { status: 500 });
  }
}
