import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import { mobileMeScheduleResponseSchema, mobileScheduleQuerySchema } from "@dubgrid/contracts";
import { loadMobileMeSchedulePayload } from "@dubgrid/mobile-api-core";
import {
  fetchMobileScheduleEntries,
  fetchMobileScheduleNotes,
  resolveMobileDateRange,
  requireMobileAuth,
} from "@/features/mobile/server";
import { fetchOwnEmployeeForRead } from "@/features/mobile/server/own-employee";
import {
  fetchMobileRequestResults,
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
  const payload = await loadMobileMeSchedulePayload(auth, range, {
    fetchLinkedEmployeeForUser: fetchOwnEmployeeForRead,
    // The viewer's own publishes read "by you" in each shift's footer.
    fetchMobileScheduleEntries: (serviceClient, scope) =>
      fetchMobileScheduleEntries(serviceClient, { ...scope, viewerUserId: auth.user.id }),
    fetchMobileScheduleNotes,
  });
  const requestResults = payload.employee
    ? await fetchMobileRequestResults(auth, payload.employee.id, range)
    : NO_REQUEST_STORIES;
  return json(
    mobileMeScheduleResponseSchema.parse({
      ...payload,
      entries: withRequestResults(payload.entries, requestResults),
    }),
  );
}
