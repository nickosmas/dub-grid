import { NextRequest, NextResponse } from "next/server";
import {
  createProfileChangeRequest,
  createProfileChangeRequestSchema,
  listOwnProfileChangeRequests,
} from "@/features/account/server";
import { validateCsrfOrigin } from "@/lib/csrf";
import { apiErrorResponse } from "@/lib/error-handling";
import { API_ERRORS } from "@dubgrid/client-errors";
import { requireSelfServiceOrg } from "@/app/api/shared/permissions";

export async function GET(req: NextRequest) {
  const requestedOrgId = req.nextUrl.searchParams.get("orgId");
  if (!requestedOrgId) {
    return NextResponse.json({ error: "Missing orgId" }, { status: 400 });
  }
  const orgAuth = await requireSelfServiceOrg(req, requestedOrgId);
  if ("response" in orgAuth) return orgAuth.response;

  const requests = await listOwnProfileChangeRequests({
    serviceClient: orgAuth.serviceClient,
    userId: orgAuth.actor.id,
    orgId: orgAuth.orgId,
  });
  return NextResponse.json({ requests });
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = createProfileChangeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  try {
    const orgAuth = await requireSelfServiceOrg(req, parsed.data.orgId);
    if ("response" in orgAuth) return orgAuth.response;
    const request = await createProfileChangeRequest({
      serviceClient: orgAuth.serviceClient,
      user: orgAuth.actor,
      orgId: orgAuth.orgId,
      type: parsed.data.type,
      requestedChanges: parsed.data.requestedChanges,
      requestNote: parsed.data.requestNote,
    });
    return NextResponse.json({ request }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error, "We couldn't send your request. Try again.", 400);
  }
}
