import { orgDb } from "@/lib/db/org-db";
import { auditOrigin } from "@/lib/audit/origin";
import { writeAuditLog } from "@/lib/audit/write";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireOrgPermissions } from "@/app/api/shared/permissions";
import { validateCsrfOrigin } from "@/lib/csrf";
import { forbidIfSandboxCookie, requireSensitiveActionAuth } from "@/lib/api-auth";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { cancelSubscription } from "@/lib/stripe";
import { cacheDel, CacheKey } from "@/lib/cache";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { API_ERRORS } from "@dubgrid/client-errors";

export const dynamic = "force-dynamic";

const DELETE_ORG_AUDIT_ACTION = "organization.deleted";

const bodySchema = z.object({
  orgId: z.guid(),
  confirmation: z.string().min(1),
});

/**
 * POST /api/organizations/delete
 * Soft-deletes the caller's organization: marks it archived, cancels the
 * Stripe subscription, and writes an audit entry. Reversible by a gridmaster.
 *
 * Authorization: super_admin of the target org only. The gridmaster portal
 * has its own org-management path.
 *
 * Body: { orgId, confirmation: "DELETE <ORG NAME>" }
 */
export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;
  const sandboxBlock = forbidIfSandboxCookie(req);
  if (sandboxBlock) return sandboxBlock;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }
  const { orgId, confirmation } = parsed.data;

  // Only a super_admin of this org may delete it. Allow even when the org is
  // billing-locked or setup is incomplete, so a stuck org can still be closed.
  const authorized = await requireOrgPermissions(
    req,
    orgId,
    (permissions) => permissions.isSuperAdmin,
    { allowLockedOrganization: true, allowDuringSetup: true },
  );
  if ("response" in authorized) return authorized.response;
  const { actor, serviceClient, orgId: effectiveOrgId } = authorized;

  const assurance = await requireSensitiveActionAuth(req);
  if ("response" in assurance) return assurance.response;

  const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, actor.id);
  if (misconfigured) {
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
  if (limited) {
    return NextResponse.json(
      { error: API_ERRORS.RATE_LIMITED },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
    );
  }

  // Load the org so we can match the typed confirmation and skip double-deletes.
  const { data: org, error: orgError } = await serviceClient
    .from("organizations")
    .select("id, name, slug, archived_at")
    .eq("id", effectiveOrgId)
    .maybeSingle();

  if (orgError || !org) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 });
  }

  if (org.archived_at) {
    return NextResponse.json(
      { error: "This organization has already been deleted." },
      { status: 409 },
    );
  }

  if (confirmation !== `DELETE ${org.name}`) {
    return NextResponse.json(
      { error: `Confirmation text must be exactly: DELETE ${org.name}` },
      { status: 400 },
    );
  }

  // Soft delete: mark archived and cancel billing. The access gates
  // (middleware + JWT hook) treat archived_at the same as suspended_at, so
  // members lose access once their cached/active token clears.
  const { error: archiveError } = await serviceClient
    .from("organizations")
    .update({
      archived_at: new Date().toISOString(),
      subscription_status: "canceled",
      payment_grace_started_at: null,
    })
    .eq("id", effectiveOrgId);

  if (archiveError) {
    Sentry.captureException(archiveError, {
      extra: { orgId: effectiveOrgId, context: "org-deletion" },
    });
    logger.error({ error: archiveError, orgId: effectiveOrgId }, "Failed to archive organization");
    return NextResponse.json(
      { error: "Couldn't delete that organization. Try again." },
      { status: 500 },
    );
  }

  // The public subdomain lookup caches {id, name} by slug with a long TTL —
  // invalidate immediately so an archived org's subdomain stops resolving
  // right away instead of appearing valid until the cache expires.
  if (org.slug) {
    await cacheDel(CacheKey.orgBySlug(org.slug));
  }

  // Cancel the Stripe subscription. A Stripe failure must not block the
  // delete: the org is already archived. Log and continue.
  let stripeCanceled = false;
  let billingCancelFailed = false;
  try {
    const { data: sub, error: subError } = await orgDb(serviceClient, effectiveOrgId)
      .query("subscriptions", (rows) => rows.select("stripe_subscription_id"))
      .maybeSingle();
    if (subError) throw subError;
    if (sub?.stripe_subscription_id) {
      try {
        await cancelSubscription(sub.stripe_subscription_id);
      } catch (cancelError) {
        // Stripe answers this for one that already ended, which is what we want.
        if ((cancelError as { code?: string }).code !== "resource_missing") throw cancelError;
      }
      await orgDb(serviceClient, effectiveOrgId).query("subscriptions", (rows) =>
        rows.update({ status: "canceled" }),
      );
      stripeCanceled = true;
    }
  } catch (stripeError) {
    billingCancelFailed = true;
    Sentry.captureException(stripeError, {
      extra: { orgId: effectiveOrgId, context: "org-deletion-stripe" },
    });
    logger.error(
      { error: stripeError, orgId: effectiveOrgId },
      "Failed to cancel Stripe subscription on org deletion",
    );
  }

  await writeAuditLog(serviceClient, {
    ...(await auditOrigin()),
    org_id: effectiveOrgId,
    actor_id: actor.id,
    actor_email: actor.email,
    action: DELETE_ORG_AUDIT_ACTION,
    resource_type: "organization",
    resource_id: effectiveOrgId,
    details: {
      name: org.name,
      stripeCanceled,
      ...(billingCancelFailed ? { billingCancelFailed } : {}),
    },
  });

  logger.info({ orgId: effectiveOrgId, actorId: actor.id }, "Organization deleted");

  return NextResponse.json({
    success: true,
    ...(billingCancelFailed ? { billingCancelFailed } : {}),
  });
}
