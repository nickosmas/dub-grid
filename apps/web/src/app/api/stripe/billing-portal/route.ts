import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createBillingPortalSession,
  writeBillingPortalOpenedAuditLog,
  requireStripeEnabled,
} from "@/lib/stripe";
import { validateCsrfOrigin } from "@/lib/csrf";
import { refuseWhileBillingOff } from "@/lib/billing-policy";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { forbidIfSandboxCookie } from "@/lib/api-auth";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { resolveBillingReturnUrl } from "@/features/billing/server";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { API_ERRORS } from "@dubgrid/client-errors";

const bodySchema = z.object({
  orgId: z.guid(),
  returnUrl: z.string().url(),
});

export async function POST(req: NextRequest) {
  // ── CSRF: validate Origin header ──────────────────────────────────
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
    }
    const { orgId: requestedOrgId } = parsed.data;
    const returnUrl = resolveBillingReturnUrl(parsed.data.returnUrl, [
      req.headers.get("origin"),
      req.nextUrl.origin,
    ]);
    if (!returnUrl) {
      return NextResponse.json(
        { error: "That link looks wrong. Start again from your billing settings." },
        { status: 400 },
      );
    }

    const auth = await requireOrgPermissions(
      req,
      requestedOrgId,
      (permissions) => permissions.isGridmaster || permissions.isSuperAdmin,
      { allowLockedOrganization: true, allowDuringSetup: true },
    );
    if ("response" in auth) return auth.response;
    const supabase = auth.serviceClient;
    // Sandbox cookies were refused above, so this equals the requested id;
    // every route still binds the organization from authorization alone.
    const orgId = auth.orgId;

    const { limited, reset, misconfigured } = await checkRateLimit(
      apiLimiter,
      `billing-portal:${auth.actor.id}:${orgId}`,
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

    // Checked after auth + rate-limiting (not before) so a disabled flag can't be
    // used to probe this route for free, unauthenticated and unrate-limited.
    const stripeDisabled = await requireStripeEnabled();
    if (stripeDisabled) return stripeDisabled;
    const billingOff = await refuseWhileBillingOff(supabase);
    if (billingOff) return billingOff;

    const { data: org, error: orgError } = await supabase
      .from("organizations")
      .select("stripe_customer_id")
      .eq("id", orgId)
      .single();

    if (orgError || !org?.stripe_customer_id) {
      return NextResponse.json({ error: "No billing account found" }, { status: 404 });
    }

    const portalSession = await createBillingPortalSession(org.stripe_customer_id, returnUrl);
    await writeBillingPortalOpenedAuditLog(supabase, {
      orgId,
      actor: {
        id: auth.actor.id,
        email: auth.actor.email,
      },
    });
    return NextResponse.json({ url: portalSession.url });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "billing-portal" } });
    logger.error({ error: err }, "Failed to create billing portal session");
    return NextResponse.json(
      { error: "Couldn't open the billing portal. Try again." },
      { status: 500 },
    );
  }
}
