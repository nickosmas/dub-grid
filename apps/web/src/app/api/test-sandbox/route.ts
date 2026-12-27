import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthenticatedUserWithTokenClaims, requirePlatformPermission } from "@/lib/api-auth";
import { validateCsrfOrigin } from "@/lib/csrf";
import { apiLimiter, checkRateLimit } from "@/lib/rate-limit";
import { retryAfterSeconds } from "@/lib/retry-after";
import { findUsableSandbox, getTestSandboxAccess } from "@/lib/sandbox-access";
import { getServiceClient } from "@/lib/supabase-service";
import {
  SANDBOX_COOKIE_NAME,
  SANDBOX_OPEN_ELSEWHERE_CODE,
  encodeSandboxCookieValue,
} from "@/lib/sandbox-cookie";
import { createSampleOrganization } from "@/features/test-sandbox/sample-organization";
import {
  createSandboxForUser,
  deleteSandboxForUser,
  deleteSessionSandboxes,
  findActiveSandboxForUser,
  findSandboxFromOtherSession,
} from "@/features/test-sandbox/server";
import { API_ERRORS, DEFAULT_ERROR_FALLBACK } from "@dubgrid/client-errors";
import logger from "@/lib/logger";
import * as Sentry from "@/lib/sentry";
import { formatClientErrorMessage } from "@/lib/client-facing";

export const dynamic = "force-dynamic";

const requestSchema = z.discriminatedUnion("action", [
  // replaceExisting: the person saw that a sandbox is open in another session
  // and chose to discard it. Without it, Enter refuses rather than deleting.
  // sample: a DubGrid team member's sample organization, copied from nobody.
  z.object({
    action: z.literal("enter"),
    replaceExisting: z.boolean().optional(),
    sample: z.boolean().optional(),
  }),
  z.object({ action: z.literal("exit") }),
  // Reset = wipe and re-create. Used by the banner's Reset button so the
  // user can discard accumulated sandbox changes and start with a fresh
  // clone of the source org.
  z.object({ action: z.literal("reset") }),
]);

// One week — long enough that browser restarts don't kick the user out of
// sandbox mode. The cookie is still cleared explicitly on Exit, so this is
// purely about durability across normal tab/window churn.
const SANDBOX_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function getClaimOrgId(claims: { org_id?: unknown }): string | null {
  return typeof claims.org_id === "string" && claims.org_id.length > 0 ? claims.org_id : null;
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  // The token's own claims, not the sandbox-rewritten ones. Exit has to work
  // while the sandbox cookie is stale (the rewriting helper refuses such a
  // request outright), and Enter takes its source organization from the real
  // session rather than from a sandbox that is already open.
  const auth = await requireAuthenticatedUserWithTokenClaims(req);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const serviceClient = getServiceClient();

  try {
    if (parsed.data.action === "exit") {
      // By session, not by cookie: a stale or missing cookie still exits
      // cleanly, and a sandbox open on another device stays.
      await deleteSessionSandboxes({
        serviceClient,
        actor: auth.user,
        sessionId: auth.sessionId,
      });
      const response = NextResponse.json({ success: true });
      response.cookies.set(SANDBOX_COOKIE_NAME, "", { path: "/", maxAge: 0 });
      return response;
    }

    // action === "enter" or "reset". Both clone the source org, which is
    // far more expensive than exit — rate-limit them (per user) so a client
    // can't spam reset and hammer the clone path. Exit is intentionally not
    // throttled: a user must always be able to leave sandbox mode.
    const { limited, reset, misconfigured } = await checkRateLimit(apiLimiter, auth.user.id);
    if (misconfigured) {
      return NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 });
    }
    if (limited) {
      return NextResponse.json(
        { error: API_ERRORS.RATE_LIMITED },
        {
          status: 429,
          headers: { "Retry-After": String(retryAfterSeconds(reset)) },
        },
      );
    }

    const isReset = parsed.data.action === "reset";
    const existing = await findActiveSandboxForUser(serviceClient, auth.user.id, auth.sessionId);

    // A sandbox copied from no organization is a team member's sample. Only a
    // live team role opens or resets one.
    const isSample = isReset
      ? existing !== null && existing.sourceOrgId === null
      : parsed.data.action === "enter" && parsed.data.sample === true;
    if (isSample) {
      const team = await requirePlatformPermission(req, "sample.use");
      if ("response" in team) return team.response;
    }

    // Enter starts from this verified session's organization claim. Reset
    // starts from the source recorded on the current session's authoritative
    // sandbox row, never from the globally mutable profiles.org_id fallback.
    const sourceOrgId = isReset ? (existing?.sourceOrgId ?? null) : getClaimOrgId(auth.claims);
    if (!sourceOrgId && !isSample) {
      return NextResponse.json(
        { error: "Pick an organization before starting Practice Mode." },
        { status: 400 },
      );
    }

    // Read live rather than from the token's claims, which trail a role change
    // until the session refreshes: this is the access the sandbox is made with.
    const access =
      isSample || !sourceOrgId
        ? null
        : await getTestSandboxAccess(serviceClient, auth.user.id, sourceOrgId);
    if (!isSample && !access) {
      return NextResponse.json(
        { error: "You need to belong to this organization to use Practice Mode." },
        { status: 403 },
      );
    }
    // A sandbox open in another session would be discarded below. Ask first:
    // the person may still be working in it in another window or device.
    const replaceExisting = parsed.data.action === "enter" && parsed.data.replaceExisting === true;
    if (!isReset && !existing && !replaceExisting) {
      const elsewhere = await findSandboxFromOtherSession(
        serviceClient,
        auth.user.id,
        auth.sessionId,
      );
      if (elsewhere) {
        return NextResponse.json(
          {
            error: isSample
              ? "You already have the sample organization open in another window or device. Opening it here closes it there and discards those changes."
              : "You already have Practice Mode open in another window or device. Starting it here closes it there and discards those changes.",
            code: SANDBOX_OPEN_ELSEWHERE_CODE,
            startedAt: elsewhere.startedAt,
          },
          { status: 409 },
        );
      }
    }

    // For "enter": reuse the existing sandbox if there is one (typical case is
    // the user re-clicking enter from another tab and expecting their
    // in-progress work back). For "reset": ignore it — we recreate below.
    // One sandbox is retained per user. A sandbox from another browser session
    // is invalid for this request and is removed before this session creates
    // its own, so stale state cannot silently migrate between sessions.
    // A sandbox this session cloned from another organization (before an
    // organization switch) is not reusable: its source is not the one just
    // checked, and reusing it answered 200 and then refused every request. Nor
    // is one that ended because the owner's access changed since.
    const isReusable =
      !isReset &&
      existing !== null &&
      existing.sourceOrgId === (isSample ? null : sourceOrgId) &&
      (await findUsableSandbox(serviceClient, {
        sandboxOrgId: existing.id,
        userId: auth.user.id,
        sessionId: auth.sessionId,
      })) !== null;
    const reusable = isReusable ? existing : null;
    if (!reusable) {
      await deleteSandboxForUser({ serviceClient, actor: auth.user });
    }

    const owner = { serviceClient, actor: auth.user, sessionId: auth.sessionId };
    const created = reusable
      ? null
      : sourceOrgId && access
        ? await createSandboxForUser({ ...owner, sourceOrgId, access })
        : await createSampleOrganization(owner);
    const sandbox = created ?? reusable!;
    // Every lesson should have an example, so this is ours to look into.
    if (created?.missingLessons.length) {
      logger.warn(
        { sourceOrgId, isSample, lessons: created.missingLessons },
        "Test sandbox has lessons without an example",
      );
      Sentry.captureMessage("Test sandbox has lessons without an example", "warning");
    }

    const response = NextResponse.json({
      success: true,
      sandbox: { id: sandbox.id, slug: sandbox.slug, reused: Boolean(reusable) },
      ...(created ? { missingLessons: created.missingLessons } : {}),
    });
    response.cookies.set(
      SANDBOX_COOKIE_NAME,
      encodeSandboxCookieValue({
        sandboxOrgId: sandbox.id,
        userId: auth.user.id,
        sessionId: auth.sessionId,
      }),
      {
        path: "/",
        // Server-only: the cookie is set, read (middleware + api-auth), and
        // cleared (action: "exit") entirely server-side. No client JS reads it,
        // so HttpOnly closes the JS-readability gap with no functional cost.
        httpOnly: true,
        sameSite: "lax",
        // Secure over https only, as the auth cookies (authCookieOptions):
        // WebKit refuses a Secure cookie set over plain http, even on
        // localhost, so the sandbox never opened there.
        secure: req.nextUrl.protocol === "https:",
        maxAge: SANDBOX_COOKIE_MAX_AGE_SECONDS,
      },
    );
    return response;
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "test-sandbox" } });
    logger.error({ error }, "Failed to toggle sandbox mode");
    return NextResponse.json(
      { error: formatClientErrorMessage(error, DEFAULT_ERROR_FALLBACK) },
      { status: 500 },
    );
  }
}
