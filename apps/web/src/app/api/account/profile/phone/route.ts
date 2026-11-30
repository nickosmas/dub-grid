import { NextRequest, NextResponse } from "next/server";
import { updateSelfLinkedEmployeePhone } from "@/features/account/server";
import { requireAuthenticatedUser } from "@/lib/api-auth";
import { requireSelfServiceOrg } from "@/app/api/shared/permissions";
import { validateCsrfOrigin } from "@/lib/csrf";
import { getEmployeeContactConflict } from "@/lib/employee-contact-conflicts";
import {
  buildStaffValidationErrorResponse,
  getStaffFieldErrorsFromZod,
} from "@/lib/staff-validation";
import { optionalUsPhoneSchema } from "@dubgrid/contracts";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/error-handling";
import { extractRawErrorMessage } from "@/lib/client-facing";
import { API_ERRORS } from "@dubgrid/client-errors";
import { changedElsewhereMessage } from "@dubgrid/domain";

const phoneUpdateSchema = z.object({
  orgId: z.guid(),
  phone: optionalUsPhoneSchema,
  expectedVersion: z.number().int().nonnegative().optional(),
});

export async function PATCH(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  try {
    const auth = await requireAuthenticatedUser(req);
    if ("response" in auth) return auth.response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
    }

    const parsed = phoneUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return buildStaffValidationErrorResponse(getStaffFieldErrorsFromZod(parsed.error));
    }

    const orgAuth = await requireSelfServiceOrg(req, parsed.data.orgId);
    if ("response" in orgAuth) return orgAuth.response;

    return NextResponse.json(
      await updateSelfLinkedEmployeePhone({
        userId: orgAuth.actor.id,
        userEmail: orgAuth.actor.email ?? null,
        orgId: orgAuth.orgId,
        phone: parsed.data.phone,
        expectedVersion: parsed.data.expectedVersion,
      }),
    );
  } catch (error) {
    const profileConflict = error as { code?: string; employee?: unknown };
    if (profileConflict.code === "EMPLOYEE_CONFLICT" && profileConflict.employee) {
      return NextResponse.json(
        {
          error: changedElsewhereMessage("your profile"),
          code: "EMPLOYEE_CONFLICT",
          employee: profileConflict.employee,
        },
        { status: 409 },
      );
    }
    const contactConflict = getEmployeeContactConflict(error);
    if (contactConflict) {
      return NextResponse.json(contactConflict, { status: 409 });
    }

    const rawMessage = extractRawErrorMessage(error) ?? "";
    const status = rawMessage.includes("changed elsewhere") ? 409 : 400;
    return apiErrorResponse(error, "We couldn't update your phone number. Try again.", status);
  }
}
