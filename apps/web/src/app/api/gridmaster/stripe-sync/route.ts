import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { syncSubscriptionToDb } from "@/lib/stripe";
import { getServiceClient } from "@/lib/supabase-service";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";

const bodySchema = z.object({
  orgId: z.guid(),
});

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const auth = await requirePlatformPermission(req, "billing.manage");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  // Input
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });

  const { limited, reset, misconfigured } = await checkRateLimit(
    apiLimiter,
    `gridmaster-stripe-sync:${user.id}:${parsed.data.orgId}`,
  );
  if (misconfigured) {
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
  if (limited) {
    return NextResponse.json(
      { error: API_ERRORS.RATE_LIMITED },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfterSeconds(reset)),
        },
      },
    );
  }

  try {
    await syncSubscriptionToDb(parsed.data.orgId);

    // Audit
    try {
      const admin = getServiceClient();
      await writeGridmasterAuditLog({
        serviceClient: admin,
        actor: user,
        action: "billing.synced",
        resourceType: "organization",
        resourceId: parsed.data.orgId,
        orgId: parsed.data.orgId,
        request: req,
      });
    } catch (e) {
      logger.error({ err: e }, "Failed to audit billing sync");
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "gridmaster-stripe-sync" } });
    logger.error({ err, path: "/api/gridmaster/stripe-sync" }, "Stripe sync failed");
    return NextResponse.json(
      { error: "We couldn't sync that. Try again in a moment." },
      { status: 500 },
    );
  }
}
