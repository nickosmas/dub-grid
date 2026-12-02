import { orgDb } from "@/lib/db/org-db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { optionalUsPhoneSchema, staffNameSchema } from "@dubgrid/contracts";
import { validateCsrfOrigin } from "@/lib/csrf";
import { requireAuthenticatedUser, requireSensitiveActionAuth } from "@/lib/api-auth";
import { getServiceClient } from "@/lib/supabase-service";
import { canManageEmployees, isGridmasterActor } from "@/app/api/employees/shared";
import { resolveEffectiveOrgId } from "@/app/api/shared/permissions";
import {
  buildStaffValidationErrorResponse,
  getStaffFieldErrorsFromZod,
  validateStaffOrgReferences,
} from "@/lib/staff-validation";
import { API_ERRORS } from "@dubgrid/client-errors";
import logger from "@/lib/logger";
import { SHARED_ACCOUNT_NAME_MESSAGE } from "@/features/employees/server/account-name";
import { belongsElsewhere } from "@/features/employees/server/shared-membership";

const patchSchema = z.object({
  orgId: z.guid(),
  userId: z.guid(),
  firstName: staffNameSchema.optional(),
  lastName: staffNameSchema.optional(),
  phone: optionalUsPhoneSchema.optional(),
  departmentIds: z.array(z.number().int()).optional(),
  deptAdminIds: z.array(z.number().int()).optional(),
});

export async function PATCH(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) return csrfError;

  const auth = await requireAuthenticatedUser(req);
  if ("response" in auth) return auth.response;
  const { user } = auth;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return buildStaffValidationErrorResponse(getStaffFieldErrorsFromZod(parsed.error));
  }

  const { userId, firstName, lastName, phone, departmentIds, deptAdminIds } = parsed.data;
  // Effective (sandbox-redirected) org; resolved inside the try, declared here
  // so the catch block can reference it for logging. (H-1)
  let orgId = parsed.data.orgId;
  const serviceClient = getServiceClient();

  try {
    // Resolve the effective org: if the caller is in sandbox mode, route the
    // check AND the mutation to their sandbox, never the raw request orgId
    // (otherwise a sandbox user could mutate the real org). See H-1.
    orgId = await resolveEffectiveOrgId(req, user.id, parsed.data.orgId);

    const hasPermission = await canManageEmployees(req, serviceClient, user.id, orgId);
    if (!hasPermission) {
      return NextResponse.json({ error: API_ERRORS.CANNOT_MANAGE_EMPLOYEES }, { status: 403 });
    }

    // The profiles update below is not itself org-scoped (profiles is a
    // global table), so without this check an admin of orgId could edit an
    // arbitrary user's name in an unrelated org just by supplying their
    // userId. Confirm the target is actually an active member of orgId first.
    const { data: targetMembership } = await orgDb(serviceClient, orgId)
      .query("organization_memberships", (rows) =>
        rows.select("user_id, department_ids, dept_admin_ids"),
      )
      .eq("user_id", userId)
      .is("archived_at", null)
      .maybeSingle();
    if (!targetMembership) {
      return NextResponse.json({ error: "User membership not found" }, { status: 404 });
    }

    const referenceErrors = await validateStaffOrgReferences(serviceClient, orgId, {
      departmentIds,
      deptAdminIds,
    });
    if (Object.keys(referenceErrors).length > 0) {
      return buildStaffValidationErrorResponse(referenceErrors);
    }

    // Which departments a person manages is a grant, so a Gridmaster's change
    // to it needs fresh proof, as its permission changes do (F-68).
    const scopeChanged =
      !sameIdSet(departmentIds, targetMembership.department_ids) ||
      !sameIdSet(deptAdminIds, targetMembership.dept_admin_ids);
    if (scopeChanged && (await isGridmasterActor(serviceClient, user.id))) {
      const assurance = await requireSensitiveActionAuth(req);
      if ("response" in assurance) return assurance.response;
    }

    if (firstName !== undefined || lastName !== undefined) {
      // With no staff record here, their name lives only on the account,
      // which another organization shares; only they change it then
      // (owner, 2026-12-02; F-209).
      if (await belongsElsewhere(serviceClient, userId, orgId)) {
        const { data: current, error: currentError } = await serviceClient
          .from("profiles")
          .select("first_name, last_name")
          .eq("id", userId)
          .maybeSingle();
        if (currentError) throw currentError;
        const renamed =
          (firstName !== undefined && firstName !== (current?.first_name ?? "")) ||
          (lastName !== undefined && lastName !== (current?.last_name ?? ""));
        if (renamed) {
          return buildStaffValidationErrorResponse({ firstName: SHARED_ACCOUNT_NAME_MESSAGE });
        }
      }
      const profileUpdate: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (firstName !== undefined) profileUpdate.first_name = firstName;
      if (lastName !== undefined) profileUpdate.last_name = lastName;
      const { error } = await serviceClient.from("profiles").update(profileUpdate).eq("id", userId);
      if (error) throw error;
    }

    if (phone !== undefined || departmentIds !== undefined || deptAdminIds !== undefined) {
      const membershipUpdate: Record<string, unknown> = {};
      if (phone !== undefined) membershipUpdate.phone = phone;
      if (departmentIds !== undefined) {
        membershipUpdate.department_ids = departmentIds;
        if (deptAdminIds !== undefined) {
          const departmentIdSet = new Set(departmentIds);
          membershipUpdate.dept_admin_ids = deptAdminIds.filter((id) => departmentIdSet.has(id));
        }
      } else if (deptAdminIds !== undefined) {
        membershipUpdate.dept_admin_ids = deptAdminIds;
      }

      const { error } = await orgDb(serviceClient, orgId)
        .query("organization_memberships", (rows) => rows.update(membershipUpdate))
        .eq("user_id", userId)
        .is("archived_at", null);
      if (error) throw error;
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, "organization app-only-user PATCH failed");
    return NextResponse.json(
      { error: "We couldn't update that account. Try again." },
      { status: 500 },
    );
  }
}

/** An omitted list changes nothing; otherwise compare as sets. */
function sameIdSet(next: number[] | undefined, current: number[] | null | undefined): boolean {
  if (next === undefined) return true;
  const currentSet = new Set(current ?? []);
  return next.length === currentSet.size && next.every((id) => currentSet.has(id));
}
