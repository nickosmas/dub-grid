import { NextRequest, NextResponse, after } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  refusePlatformAction,
  requirePlatformPermission,
  requireSensitiveActionAuth,
} from "@/lib/api-auth";
import { announcePlatformChange } from "@/lib/announce-platform-change";
import { validateCsrfOrigin } from "@/lib/csrf";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { getServiceClient } from "@/lib/supabase-service";
import { invalidatePlatformFlagsCache, PLATFORM_FLAGS_TAG } from "@/lib/feature-flags";
import { invalidatePlatformBillingPolicyCache } from "@/lib/billing-policy";
import { moveDeadlinesForPaymentsReturn, type MovedDeadline } from "@/lib/payments-return";
import { dispatchNotificationEvent } from "@/features/notifications/server/events";
import { platformSwitch } from "@/features/gridmaster/platform-switches";
import {
  writeGridmasterAuditLog,
  writeGridmasterAuditLogAfterCommit,
} from "@/app/api/gridmaster/_lib/audit";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { changedElsewhereMessage } from "@dubgrid/domain";

/**
 * Drops both caching layers behind isFeatureEnabled: Redis (shared across
 * instances) and Next's Data Cache (per deployment region, and what the
 * prerendered pages read through). Missing the second one would leave a
 * flipped kill switch invisible for up to its TTL.
 */
async function dropFlagCaches(): Promise<void> {
  await invalidatePlatformFlagsCache();
  // `{ expire: 0 }` purges rather than merely marking stale — a gridmaster
  // flipping a kill switch mid-incident should not be served the old value
  // once more while the new one revalidates. (`updateTag` would be the more
  // direct spelling, but it is Server-Action-only and this codebase has no
  // Server Actions.)
  revalidateTag(PLATFORM_FLAGS_TAG, { expire: 0 });
  // The billing policy carries when payments went off.
  await invalidatePlatformBillingPolicyCache();
}

const BILLING_FLAG = "stripe";
const UNIQUE_VIOLATION = "23505";

const updateSchema = z.object({
  key: z.string().min(1),
  enabled: z.boolean(),
  // Null for a switch nobody has touched, which has no row yet.
  expectedUpdatedAt: z.string().nullable(),
});

type PlatformFlagRow = {
  key: string;
  enabled: boolean;
  description: string;
  updated_by: string | null;
  updated_at: string;
};

function toPlatformFeatureFlag(row: PlatformFlagRow) {
  return {
    key: row.key,
    enabled: row.enabled,
    description: row.description,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

/** Gives organizations time to pay before payments come back, and records each new date. */
async function preparePaymentsReturn(
  serviceClient: ReturnType<typeof getServiceClient>,
  actor: { id: string; email?: string | null },
  current: PlatformFlagRow,
  req: NextRequest,
): Promise<MovedDeadline[]> {
  const moved = await moveDeadlinesForPaymentsReturn(serviceClient, current.updated_at);
  for (const org of moved) {
    await writeGridmasterAuditLogAfterCommit({
      serviceClient,
      actor,
      action: org.reason === "trial" ? "billing.trial_changed" : "billing.payment_deadline_changed",
      resourceType: "organization",
      resourceId: org.orgId,
      orgId: org.orgId,
      details:
        org.reason === "trial"
          ? { previous_trial_ends_at: org.previousStart, trial_ends_at: org.start }
          : { previous_deadline: org.previousDeadline, deadline: org.deadline },
      request: req,
    });
  }
  return moved;
}

export async function GET(req: NextRequest) {
  const auth = await requirePlatformPermission(req, "features.manage");
  if ("response" in auth) return auth.response;

  try {
    const { data, error } = await getServiceClient()
      .from("platform_feature_flags")
      .select("key, enabled, description, updated_by, updated_at")
      .order("key");
    if (error) throw error;

    return NextResponse.json({ flags: (data as PlatformFlagRow[]).map(toPlatformFeatureFlag) });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "gridmaster-platform-flags-get" } });
    logger.error({ err }, "Failed to load platform feature flags");
    return NextResponse.json(
      { error: "Couldn't load the feature controls. Refresh and try again." },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const auth = await requirePlatformPermission(req, "features.manage");
  if ("response" in auth) return auth.response;
  const { user } = auth;

  const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, user.id);
  if (misconfigured) {
    return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
  }
  if (limited) {
    return NextResponse.json(
      { error: API_ERRORS.RATE_LIMITED },
      { status: 429, headers: { "Retry-After": String(retryAfterSeconds(reset)) } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }
  const { key, enabled, expectedUpdatedAt } = parsed.data;
  const known = platformSwitch(key);
  if (!known) return NextResponse.json({ error: "Unknown feature flag." }, { status: 404 });
  // Turning this one off stops billing for every organization.
  if (key === BILLING_FLAG && !enabled) {
    const refusal = refusePlatformAction(auth, "billing.switch");
    if (refusal) return refusal;
  }
  // Deleting accounts is for whoever may delete one by hand.
  if (known.startsOff && enabled) {
    const refusal = refusePlatformAction(auth, "people.delete");
    if (refusal) return refusal;
  }
  // Off reaches every organization at once, and turning a feature back on never
  // waits. A job that starts off does harm when it is on, so there it's reversed.
  if (enabled === Boolean(known.startsOff)) {
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) return assurance.response;
  }

  try {
    const serviceClient = getServiceClient();

    let moved: MovedDeadline[] = [];
    if (key === BILLING_FLAG && expectedUpdatedAt !== null) {
      const { data, error: currentError } = await serviceClient
        .from("platform_feature_flags")
        .select("key, enabled, description, updated_by, updated_at")
        .eq("key", key)
        .maybeSingle();
      if (currentError) throw currentError;
      const current = data as PlatformFlagRow | null;
      if (current?.updated_at === expectedUpdatedAt) {
        // The row dates the outage, so writing "off" again would restart it.
        if (current.enabled === enabled) {
          return NextResponse.json({ flag: toPlatformFeatureFlag(current) });
        }
        if (enabled) moved = await preparePaymentsReturn(serviceClient, user, current, req);
      }
    }

    const flags = serviceClient.from("platform_feature_flags");
    const written =
      expectedUpdatedAt === null
        ? flags.insert({ key, enabled, description: known.whenOff, updated_by: user.id })
        : flags
            .update({ enabled, updated_by: user.id })
            .eq("key", key)
            .eq("updated_at", expectedUpdatedAt);
    const { data: updated, error } = await written
      .select("key, enabled, description, updated_by, updated_at")
      .maybeSingle();
    // Someone else's first change created the row in the meantime.
    if (error && error.code !== UNIQUE_VIOLATION) throw error;

    if (!updated) {
      const { data: current } = await serviceClient
        .from("platform_feature_flags")
        .select("key, enabled, description, updated_by, updated_at")
        .eq("key", key)
        .maybeSingle();
      return NextResponse.json(
        {
          error: current ? changedElsewhereMessage("this flag") : "Unknown feature flag.",
          flag: current ? toPlatformFeatureFlag(current as PlatformFlagRow) : null,
        },
        { status: current ? 409 : 404 },
      );
    }

    await dropFlagCaches();
    // After the response, when the purge above has been sent.
    after(() => announcePlatformChange(serviceClient, "platform_feature_flags"));
    const told = moved.filter((org) => org.tell);
    if (told.length > 0) {
      after(() =>
        Promise.all(
          told.map((org) =>
            dispatchNotificationEvent(user.id, {
              action: "billing_payments_returned",
              orgId: org.orgId,
              reason: org.reason,
              deadline: org.deadline,
            }),
          ),
        ),
      );
    }

    // Best-effort audit — the flag update itself already succeeded and must not
    // be reported as failed to the gridmaster just because the audit write hiccuped.
    try {
      await writeGridmasterAuditLog({
        serviceClient,
        actor: user,
        action: "platform_feature_flags.updated",
        resourceType: "platform_feature_flag",
        resourceId: key,
        details: { key, enabled, ...(moved.length > 0 ? { deadlinesMoved: moved.length } : {}) },
        request: req,
      });
    } catch (auditErr) {
      logger.error(
        { err: auditErr, key },
        "Failed to write audit log for platform feature flag update",
      );
    }

    return NextResponse.json({ flag: toPlatformFeatureFlag(updated as PlatformFlagRow) });
  } catch (err) {
    Sentry.captureException(err, { extra: { context: "gridmaster-platform-flags-post" } });
    logger.error({ err, key }, "Failed to update platform feature flag");
    return NextResponse.json(
      { error: "Couldn't update that control. Try again." },
      { status: 500 },
    );
  }
}
