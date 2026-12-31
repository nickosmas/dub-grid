import { NextResponse, type NextRequest } from "next/server";
import { mobileBootstrapResponseSchema } from "@dubgrid/contracts";
import { loadMobileBootstrapPayload } from "@dubgrid/mobile-api-core";
import {
  fetchMobileAbsenceTypes,
  fetchMobileCertifications,
  fetchMobileDepartments,
  fetchMobileFocusAreas,
  fetchMobileIndicatorTypes,
  fetchMobileRoles,
  fetchLinkedEmployeeForUser,
  fetchMobileTermsAcceptedVersion,
  fetchMobileUnreadNotificationCount,
  mapOrganizationToMobileConfig,
  requireFreshMobileAuth,
  type MobileAuthContext,
} from "@/features/mobile/server";
import { resolveMfaReenrollRequired } from "@/features/account/server";
import { isFeatureEnabled } from "@/lib/feature-flags";
import logger from "@/lib/logger";
import { createMobileOptionsHandler, withMobileCors } from "./cors";
import { withTiming, type Timer } from "@/lib/server-timing";

export const dynamic = "force-dynamic";
const CORS_METHODS = ["GET", "OPTIONS"] as const;

export const OPTIONS = createMobileOptionsHandler(CORS_METHODS);

/** What `GET /bootstrap` answers for a signed-in context; sign-in sends it too. */
export async function buildMobileBootstrap(auth: MobileAuthContext) {
  const [payload, errorReportingEnabled] = await Promise.all([
    loadMobileBootstrapPayload(auth, {
      fetchLinkedEmployeeForUser,
      fetchMobileUnreadNotificationCount,
      fetchMobileAbsenceTypes,
      fetchMobileFocusAreas,
      fetchMobileRoles,
      fetchMobileCertifications,
      fetchMobileDepartments,
      fetchMobileIndicatorTypes,
      fetchTermsAcceptedVersion: fetchMobileTermsAcceptedVersion,
      // A failed check must not take the app down; web lets them through too.
      fetchMfaReenrollRequired: async (userId: string) => {
        try {
          return await resolveMfaReenrollRequired(userId);
        } catch (error) {
          logger.warn({ error }, "mobile bootstrap two-factor re-enrollment check failed");
          return false;
        }
      },
      mapOrganizationToMobileConfig,
    }),
    isFeatureEnabled("sentry"),
  ]);
  return mobileBootstrapResponseSchema.parse({ ...payload, errorReportingEnabled });
}

async function handleGET(req: NextRequest, timer: Timer) {
  const json = (body: unknown, init?: ResponseInit) =>
    withMobileCors(req, NextResponse.json(body, init), CORS_METHODS);
  const auth = await timer.time("auth", () => requireFreshMobileAuth(req));
  if ("response" in auth) return withMobileCors(req, auth.response, CORS_METHODS);

  return json(await timer.time("fanout", () => buildMobileBootstrap(auth)));
}

export const GET = withTiming(handleGET);
