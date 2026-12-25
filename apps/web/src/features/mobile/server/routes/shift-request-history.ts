import { mobileAbsenceViewer } from "@/features/mobile/server/absence-viewer";
import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import {
  mobileShiftRequestHistoryQuerySchema,
  mobileShiftRequestHistoryResponseSchema,
} from "@dubgrid/contracts";
import { loadMobileShiftRequestHistoryPayload } from "@dubgrid/mobile-api-core";
import { scheduleViewerVisibility } from "@dubgrid/authz";
import {
  fetchRequestDeciderNames,
  fetchShiftRequestEvents,
} from "@/features/schedule/server/request-results";
import logger from "@/lib/logger";
import {
  fetchLinkedEmployeeForUser,
  fetchMobileHiddenPeople,
  fetchMobileShiftRequestHistory,
  requireMobileAuth,
} from "@/features/mobile/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return auth.response;

  const parsed = mobileShiftRequestHistoryQuerySchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_REQUEST }, { status: 400 });
  }

  try {
    const payload = await loadMobileShiftRequestHistoryPayload(auth, parsed.data, {
      fetchLinkedEmployeeForUser,
      fetchMobileShiftRequestHistory: async (serviceClient, input) =>
        fetchMobileShiftRequestHistory(serviceClient, {
          ...input,
          timeZone: auth.currentOrg.timezone,
          hiddenUserIds: await fetchMobileHiddenPeople(auth),
          absenceViewer: mobileAbsenceViewer(auth),
        }),
    });

    const events = await fetchShiftRequestEvents(
      auth.serviceClient,
      auth.currentOrg.id,
      payload.requests.map((request) => request.id),
    );
    const managers = [...events.values()].flatMap((steps) =>
      steps.flatMap((step) => (step.by === "manager" ? [step.actorUserId] : [])),
    );
    const deciders = await fetchRequestDeciderNames(
      auth.serviceClient,
      auth.currentOrg.id,
      [...payload.requests.map((request) => request.adminUserId), ...managers],
      scheduleViewerVisibility(auth.permissions, auth.currentOrg).showPublisher,
      auth.user.id,
    );
    return NextResponse.json(
      mobileShiftRequestHistoryResponseSchema.parse({
        ...payload,
        requests: payload.requests.map((request) => ({
          ...request,
          adminName: request.adminUserId ? (deciders.get(request.adminUserId) ?? null) : null,
          history: (events.get(request.id) ?? []).map(
            ({ kind, at, by, actorUserId, teammate }) => ({
              kind,
              at,
              by,
              // Only a manager's name can be hidden; the people on it are named already.
              name: by === "manager" && actorUserId ? (deciders.get(actorUserId) ?? null) : null,
              teammate,
            }),
          ),
        })),
      }),
    );
  } catch (err) {
    logger.error(
      { err, route: "mobile/shift-requests/history" },
      "Mobile shift request history failed",
    );
    return NextResponse.json(
      { error: "We couldn't load request history. Try again." },
      { status: 500 },
    );
  }
}
