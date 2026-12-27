import { NextResponse, type NextRequest } from "next/server";
import { API_ERRORS } from "@dubgrid/client-errors";
import logger from "@/lib/logger";
import { readParsedBody } from "@/lib/request-body";
import { getServiceClient } from "@/lib/supabase-service";
import { verifyOrganizationView, type OrganizationView } from "./organization-view";
import {
  ORGANIZATION_VIEW_COOKIE_NAME,
  ORGANIZATION_VIEW_ENDED_CODE,
  ORGANIZATION_VIEW_ONLY_CODE,
  ORGANIZATION_VIEW_ONLY_MESSAGE,
  parseOrganizationView,
} from "./organization-view-cookie";
import { isOutsideOrganizationView, organizationViewAllows } from "./organization-view-rules";

function cookieValue(req: NextRequest): string | undefined {
  return req.cookies?.get(ORGANIZATION_VIEW_COOKIE_NAME)?.value;
}

async function readAction(req: NextRequest): Promise<string | null> {
  try {
    const body = await readParsedBody(req);
    const action = (body as { action?: unknown } | null)?.action;
    return typeof action === "string" ? action : null;
  } catch {
    return null;
  }
}

/**
 * Refuses anything but a read from a browser that is viewing an organization.
 * Goes by the cookie alone: without it the caller is only themselves, so
 * dropping it opens nothing the view was closing.
 */
export async function refuseWhileViewing(req: NextRequest): Promise<NextResponse | null> {
  if (cookieValue(req) === undefined) return null;
  const allowed = await organizationViewAllows(req.method, new URL(req.url).pathname, () =>
    readAction(req),
  );
  if (allowed) return null;
  return NextResponse.json(
    {
      error: ORGANIZATION_VIEW_ONLY_MESSAGE,
      code: ORGANIZATION_VIEW_ONLY_CODE,
    },
    { status: 403 },
  );
}

export function clearOrganizationView(response: NextResponse): void {
  response.cookies.set(ORGANIZATION_VIEW_COOKIE_NAME, "", { path: "/", maxAge: 0 });
}

/**
 * Leaves the cookie alone. Until the browser opens another page, this one still
 * says "view only", and without the cookie its next save would be the Owner's own.
 */
function endedResponse(): NextResponse {
  return NextResponse.json(
    { error: "This session has ended.", code: ORGANIZATION_VIEW_ENDED_CODE },
    { status: 403 },
  );
}

/**
 * The organization this request is viewing, confirmed against the database, or
 * null when it isn't viewing one. A cookie that names no open view is refused
 * rather than ignored: ignoring it would answer the Owner with full access on a
 * screen that says "view only".
 */
export async function readOrganizationView(
  req: NextRequest,
  viewerId: string,
  authSessionId: string,
): Promise<{ view: OrganizationView } | { response: NextResponse } | null> {
  const value = cookieValue(req);
  if (value === undefined || isOutsideOrganizationView(new URL(req.url).pathname)) return null;
  const cookie = parseOrganizationView(value);
  if (!cookie) return { response: endedResponse() };
  try {
    const view = await verifyOrganizationView(getServiceClient(), {
      sessionId: cookie.sessionId,
      viewerId,
      authSessionId,
    });
    return view ? { view } : { response: endedResponse() };
  } catch (error) {
    logger.error({ err: error }, "organization view read failed");
    return {
      response: NextResponse.json({ error: API_ERRORS.SERVICE_UNAVAILABLE }, { status: 503 }),
    };
  }
}
