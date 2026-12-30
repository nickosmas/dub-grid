import { mobileAbsenceViewer } from "@/features/mobile/server/absence-viewer";
import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { mobileOrgScheduleResponseSchema, mobileScheduleQuerySchema } from "@dubgrid/contracts";
import {
  loadMobileOrgSchedulePayload,
  MobileApiAuthorizationError,
} from "@dubgrid/mobile-api-core";
import {
  fetchMobileHiddenPeople,
  fetchMobileScheduleEntries,
  fetchMobileScheduleNotes,
  requireMobileAuth,
  resolveMobileDateRange,
} from "@/features/mobile/server";
import { fetchOwnEmployeeForRead } from "@/features/mobile/server/own-employee";
import {
  fetchMobileRequestResults,
  seesEveryRequestResult,
  NO_REQUEST_STORIES,
  withRequestResults,
} from "@/features/mobile/server/request-results";
import { createMobileOptionsHandler, withMobileCors } from "./cors";

export const dynamic = "force-dynamic";
const CORS_METHODS = ["GET", "OPTIONS"] as const;

export const OPTIONS = createMobileOptionsHandler(CORS_METHODS);

export async function GET(req: NextRequest) {
  const json = (body: unknown, init?: ResponseInit) =>
    withMobileCors(req, NextResponse.json(body, init), CORS_METHODS);
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return withMobileCors(req, auth.response, CORS_METHODS);

  const queryResult = mobileScheduleQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!queryResult.success) {
    return json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  let range: ReturnType<typeof resolveMobileDateRange>;
  try {
    range = resolveMobileDateRange(queryResult.data);
  } catch {
    return json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }
  try {
    const payload = await loadMobileOrgSchedulePayload(auth, range, {
      fetchMobileScheduleEntries: async (serviceClient, scope) =>
        fetchMobileScheduleEntries(serviceClient, {
          ...scope,
          hiddenUserIds: await fetchMobileHiddenPeople(auth),
          absenceViewer: mobileAbsenceViewer(auth),
          viewerUserId: auth.user.id,
        }),
      fetchMobileScheduleNotes,
    });
    let requestResults: Awaited<ReturnType<typeof fetchMobileRequestResults>> = NO_REQUEST_STORIES;
    if (seesEveryRequestResult(auth.permissions)) {
      requestResults = await fetchMobileRequestResults(auth, null, range);
    } else {
      const own = await fetchOwnEmployeeForRead(
        auth.serviceClient,
        auth.currentOrg.id,
        auth.user.id,
      );
      if (own) requestResults = await fetchMobileRequestResults(auth, own.id, range);
    }
    return json(
      mobileOrgScheduleResponseSchema.parse({
        ...payload,
        entries: withRequestResults(payload.entries, requestResults),
      }),
    );
  } catch (error) {
    if (error instanceof MobileApiAuthorizationError) {
      return json(
        { error: "You don't have permission to view the organization schedule." },
        { status: 403 },
      );
    }

    throw error;
  }
}
