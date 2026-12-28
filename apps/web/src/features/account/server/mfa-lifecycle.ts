import { after, NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  createSensitiveActionStepUpRequired,
  resolveVerifiedTotpFactorPresence,
} from "@dubgrid/authz";
import { mfaLifecycleRequestSchema } from "@dubgrid/contracts";
import { createAnonClient, createTokenScopedClient } from "@/lib/api-auth";
import { verifyAccessToken } from "@/lib/auth/verify-token";
import { apiLimiter, checkRateLimit, loginLimiter } from "@/lib/rate-limit";
import { writeSecurityAuditEvent } from "@/lib/auth/security-audit";
import logger from "@/lib/logger";
import { getServiceClient } from "@/lib/supabase-service";
import { hashSessionId } from "@/lib/auth/sign-in-completion";
import { recordSelfMfaOff } from "./profile";
import { scheduleSecurityAlert } from "./security-alerts";

type LifecycleIdentity = {
  accessToken: string;
  user: User;
  claims: { org_id?: unknown };
};
type Gate = (req: NextRequest) => Promise<LifecycleIdentity | { response: NextResponse }>;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Removing the last verified factor turns two-factor off, and the person hears
 * about it from here rather than from a second request the client may never
 * make. The stored flag is updated first, so the client's later reconcile
 * finds nothing changed and does not alert again. The factor is already gone,
 * so a failure here is logged and left to that reconcile.
 */
async function settleTwoFactorOff(userId: string, orgId: string | null): Promise<void> {
  try {
    if (await recordSelfMfaOff(userId)) {
      scheduleSecurityAlert(userId, {
        action: "security_mfa_changed",
        orgId,
        targetUserId: userId,
        enabled: false,
      });
    }
  } catch (error) {
    logger.error({ error, userId }, "two-factor removal follow-up failed");
  }
}

/**
 * Drops a setup that was never finished. Unenrolling as the person makes
 * Supabase email that a verification method was removed, whatever the factor's
 * status, so this goes through Auth Admin, which sends nothing. Admin also skips
 * Supabase's own check that a verified factor needs a two-factor session, so
 * the status is read again right before the delete.
 */
async function cancelPendingSetup(
  userId: string,
  factorId: string,
): Promise<"cancelled" | "gone" | "verified" | "failed"> {
  const { mfa } = getServiceClient().auth.admin;
  const { data, error } = await mfa.listFactors({ userId });
  if (error || !data) return "failed";
  const factor = data.factors.find((candidate) => candidate.id === factorId);
  if (!factor) return "gone";
  if (factor.status !== "unverified") return "verified";
  const { error: deleteError } = await mfa.deleteFactor({ id: factorId, userId });
  return deleteError ? "failed" : "cancelled";
}

/** User-scoped provider mutations, never Auth Admin ones except to drop an
 * unfinished setup. Both transports run their existing authentication gates
 * before entering the same lifecycle. */
export function createMfaLifecycleHandler(options: {
  liveAuth: Gate;
  sensitiveAuth: Gate;
  surface: "web" | "mobile";
}) {
  return async (req: NextRequest): Promise<NextResponse> => {
    try {
      const parsed = mfaLifecycleRequestSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return reply({ error: "Check your request and try again." }, 400);
      const input = parsed.data;
      const auth = await (input.action === "enroll" || input.action === "remove"
        ? options.sensitiveAuth(req)
        : options.liveAuth(req));
      if ("response" in auth) {
        auth.response.headers.set("Cache-Control", "no-store");
        return auth.response;
      }
      const hasTotp = resolveVerifiedTotpFactorPresence(auth.user.factors);
      if (hasTotp === null)
        return reply({ error: "Couldn't check your two-factor settings. Try again." }, 503);
      const rate = await checkRateLimit(
        input.action === "reauthenticate" ? loginLimiter : apiLimiter,
        `mfa:${input.action}:${auth.user.id}`,
      );
      if (rate.misconfigured) return reply({ error: API_ERRORS.SERVICE_UNAVAILABLE }, 503);
      if (rate.limited) return reply({ error: "Wait a few minutes, then try again." }, 429);

      if (input.action === "reauthenticate") {
        // Never let a client choose another identity or downgrade a TOTP account:
        // a TOTP account re-signs in only with its code, answered on the new
        // session, so the result is a whole new aal2 session (F-62).
        if (hasTotp && !input.code) return reply(createSensitiveActionStepUpRequired("totp"), 403);
        if (!auth.user.email) return reply({ error: "Sign in again to continue." }, 401);
        const client = createAnonClient();
        let delivered = false;
        try {
          const { data, error } = await client.auth.signInWithPassword({
            email: auth.user.email,
            password: input.password,
          });
          if (error || !data.session || data.user?.id !== auth.user.id) {
            return reply(
              { error: "Couldn't confirm your password. Try again.", code: "WRONG_PASSWORD" },
              403,
            );
          }
          let session = data.session;
          const verifiedTotp = (data.user.factors ?? []).find(
            (factor) => factor.factor_type === "totp" && factor.status === "verified",
          );
          if (verifiedTotp) {
            if (!input.code) return reply(createSensitiveActionStepUpRequired("totp"), 403);
            const answered = await client.auth.mfa.challengeAndVerify({
              factorId: verifiedTotp.id,
              code: input.code,
            });
            if (answered.error || !answered.data?.access_token) {
              return reply(
                {
                  error: "Couldn't confirm that code. Enter a new code and try again.",
                  code: "WRONG_CODE",
                },
                403,
              );
            }
            session = {
              ...session,
              access_token: answered.data.access_token,
              refresh_token: answered.data.refresh_token,
            };
          } else if (resolveVerifiedTotpFactorPresence(data.user.factors) !== false) {
            return reply(createSensitiveActionStepUpRequired("totp"), 403);
          }
          // Use original signed claims, not a client org or sandbox override.
          if (typeof auth.claims.org_id === "string") {
            const scoped = createTokenScopedClient(session.access_token);
            const { error: switchError } = await scoped.rpc("switch_org", {
              target_org_id: auth.claims.org_id,
            });
            if (switchError)
              return reply(
                { error: "Couldn't keep you in this organization. Sign in again." },
                403,
              );
            const refreshed = await client.auth.refreshSession({
              refresh_token: session.refresh_token,
            });
            if (refreshed.error || !refreshed.data.session) {
              return reply({ error: "Couldn't keep you signed in. Try again." }, 503);
            }
            session = refreshed.data.session;
          }
          const verified = await verifyAccessToken(session.access_token).catch(() => null);
          if (
            !verified ||
            verified.userId !== auth.user.id ||
            (verified.claims.org_id ?? null) !== (auth.claims.org_id ?? null)
          ) {
            return reply({ error: "Couldn't keep you signed in. Try again." }, 503);
          }
          delivered = true;
          await writeSecurityAuditEvent({
            event: "security.auth.mfa",
            outcome: "succeeded",
            reason: "reauthenticated",
            actorId: auth.user.id,
            orgId: typeof auth.claims.org_id === "string" ? auth.claims.org_id : null,
            // Marks the replacement session, so it is never also recorded as
            // a new sign-in.
            metadata: {
              surface: options.surface,
              method: verifiedTotp ? "totp" : "password",
              sessionHash: hashSessionId(verified.sessionId),
            },
          });
          return reply({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          });
        } finally {
          // A failed replacement never logs out the caller's original session.
          if (!delivered) await client.auth.signOut({ scope: "local" }).catch(() => {});
        }
      }

      const client = createTokenScopedClient(auth.accessToken);
      if (input.action === "enroll") {
        if (hasTotp)
          return reply(
            { error: "Two-factor authentication is already enabled. Refresh its status." },
            409,
          );
        const result = await client.auth.mfa.enroll({
          factorType: "totp",
          friendlyName:
            options.surface === "web" ? "DubGrid Authenticator" : "Mobile App Authenticator",
          ...(options.surface === "web" ? { issuer: "DubGrid" } : {}),
        });
        if (result.error || !result.data)
          return reply({ error: "Couldn't set up two-factor authentication. Try again." }, 502);
        after(() =>
          writeSecurityAuditEvent({
            event: "security.auth.mfa",
            outcome: "succeeded",
            reason: "factor_enrollment_started",
            actorId: auth.user.id,
            orgId: typeof auth.claims.org_id === "string" ? auth.claims.org_id : null,
            metadata: { surface: options.surface, method: "totp" },
          }),
        );
        return reply(result.data);
      }

      const factor = auth.user.factors?.find((candidate) => candidate.id === input.factorId);
      if (!factor) return reply({ success: true }); // Retry after an already completed deletion.
      if (factor.factor_type !== "totp")
        return reply({ error: "You can't change this factor." }, 400);
      const orgId = typeof auth.claims.org_id === "string" ? auth.claims.org_id : null;
      const alreadyVerified = () =>
        reply({ error: "This authenticator is already verified. Refresh its status." }, 409);
      if (factor.status === "unverified") {
        const outcome = await cancelPendingSetup(auth.user.id, factor.id);
        if (outcome === "verified") return alreadyVerified();
        if (outcome === "failed")
          return reply(
            { error: "Couldn't cancel two-factor setup. Refresh, then try again." },
            502,
          );
        if (outcome === "cancelled")
          after(() =>
            writeSecurityAuditEvent({
              event: "security.auth.mfa",
              outcome: "succeeded",
              reason: "factor_enrollment_cancelled",
              actorId: auth.user.id,
              orgId,
              metadata: { surface: options.surface, method: "totp" },
            }),
          );
        return reply({ success: true });
      }
      // Cancel is never permission to remove an enrolled authenticator.
      if (input.action === "cleanup") return alreadyVerified();
      const result = await client.auth.mfa.unenroll({ factorId: factor.id });
      if (result.error)
        return reply(
          {
            error:
              "Couldn't remove your authenticator app. Refresh to see if it's still on, then try again.",
          },
          502,
        );
      after(() =>
        writeSecurityAuditEvent({
          event: "security.auth.mfa",
          outcome: "succeeded",
          reason: "factor_removed",
          actorId: auth.user.id,
          orgId,
          metadata: { surface: options.surface, method: "totp" },
        }),
      );
      const stillProtected = (auth.user.factors ?? []).some(
        (candidate) =>
          candidate.id !== factor.id &&
          candidate.factor_type === "totp" &&
          candidate.status === "verified",
      );
      if (!stillProtected) {
        await settleTwoFactorOff(auth.user.id, orgId);
      }
      return reply({ success: true });
    } catch {
      // Do not log provider errors: enrollment replies and credentials are sensitive.
      return reply(
        { error: "Couldn't change your two-factor settings. Refresh to check, then try again." },
        503,
      );
    }
  };
}
