import { orgDb } from "@/lib/db/org-db";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getRequiredStaffEmailError,
  getStaffNameError,
  getStaffNotesError,
  getOptionalUsPhoneError,
  normalizeOptionalStaffEmail,
  normalizeOptionalUsPhone,
  normalizeRequiredStaffEmail,
  normalizeStaffName,
  normalizeStaffNotes,
} from "@dubgrid/contracts";
import { z, type ZodError } from "zod";
import {
  describeCertificationRequirement,
  satisfiesCertificationRequirement,
  type RequirementItem,
} from "@/lib/credential-requirements";

type StaffFieldName =
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "contactNotes"
  | "focusAreaIds"
  | "roleIds"
  | "departmentIds"
  | "deptAdminIds"
  | "certificationId"
  | "employmentType";

export type StaffFieldErrors = Partial<Record<StaffFieldName, string>>;

type StaffTextValidationInput = {
  firstName?: string;
  lastName?: string;
  email?: string;
  optionalEmail?: string;
  phone?: string;
  contactNotes?: string;
};

type StaffReferenceValidationInput = {
  focusAreaIds?: number[];
  roleIds?: number[];
  departmentIds?: number[];
  deptAdminIds?: number[];
  certificationId?: number | null;
  /**
   * The employee's stored certification. A partial update may omit
   * `certificationId` while still changing roles, and "not being changed" must
   * not read as "holds none" when checking a role's certification requirement.
   */
  currentCertificationId?: number | null;
  /**
   * What the person already holds. Archiving a role, department or schedule area
   * leaves it on its holders, so only what an edit adds has to be active (F-306).
   */
  current?: {
    focusAreaIds?: number[] | null;
    roleIds?: number[] | null;
    departmentIds?: number[] | null;
    deptAdminIds?: number[] | null;
  };
  requireFocusArea?: boolean;
};

export function getStaffFieldErrors(input: StaffTextValidationInput): StaffFieldErrors {
  const fieldErrors: StaffFieldErrors = {};

  if (input.firstName !== undefined) {
    const error = getStaffNameError(input.firstName, "First name");
    if (error) {
      fieldErrors.firstName = error;
    }
  }

  if (input.lastName !== undefined) {
    const error = getStaffNameError(input.lastName, "Last name");
    if (error) {
      fieldErrors.lastName = error;
    }
  }

  if (input.email !== undefined) {
    const error = getRequiredStaffEmailError(input.email);
    if (error) {
      fieldErrors.email = error;
    }
  }

  if (input.optionalEmail !== undefined) {
    const normalized = input.optionalEmail.trim();
    if (normalized) {
      const error = getRequiredStaffEmailError(normalized);
      if (error) {
        fieldErrors.email = error;
      }
    }
  }

  if (input.phone !== undefined) {
    const error = getOptionalUsPhoneError(input.phone);
    if (error) {
      fieldErrors.phone = error;
    }
  }

  if (input.contactNotes !== undefined) {
    const error = getStaffNotesError(input.contactNotes);
    if (error) {
      fieldErrors.contactNotes = error;
    }
  }

  return fieldErrors;
}

export function normalizeStaffTextFields(input: StaffTextValidationInput): {
  firstName?: string;
  lastName?: string;
  email?: string;
  optionalEmail?: string;
  phone?: string;
  contactNotes?: string;
} {
  const fieldErrors = getStaffFieldErrors(input);
  if (Object.keys(fieldErrors).length > 0) {
    throw new Error(Object.values(fieldErrors)[0] ?? "Check the highlighted fields and try again.");
  }

  return {
    ...(input.firstName !== undefined ? { firstName: normalizeStaffName(input.firstName) } : {}),
    ...(input.lastName !== undefined ? { lastName: normalizeStaffName(input.lastName) } : {}),
    ...(input.email !== undefined ? { email: normalizeRequiredStaffEmail(input.email) } : {}),
    ...(input.optionalEmail !== undefined
      ? { optionalEmail: normalizeOptionalStaffEmail(input.optionalEmail) }
      : {}),
    ...(input.phone !== undefined ? { phone: normalizeOptionalUsPhone(input.phone) } : {}),
    ...(input.contactNotes !== undefined
      ? { contactNotes: normalizeStaffNotes(input.contactNotes) }
      : {}),
  };
}

export function getStaffFieldErrorsFromZod(error: ZodError): StaffFieldErrors {
  const fieldErrors: StaffFieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in fieldErrors)) {
      fieldErrors[key as StaffFieldName] = issue.message;
    }
  }
  return fieldErrors;
}

export function buildStaffValidationErrorResponse(
  fieldErrors: StaffFieldErrors,
  fallbackMessage = "Check the highlighted fields and try again.",
) {
  const message = Object.values(fieldErrors)[0] ?? fallbackMessage;
  return Response.json(
    {
      error: message,
      fieldErrors,
    },
    { status: 400 },
  );
}

async function fetchActiveIds(
  serviceClient: SupabaseClient,
  table: "focus_areas" | "organization_roles" | "departments" | "certifications",
  orgId: string,
  ids: number[],
): Promise<Set<number>> {
  if (ids.length === 0) {
    return new Set();
  }

  const { data, error } = await orgDb(serviceClient, orgId)
    .query(table, (rows) => rows.select("id"))
    .in("id", ids)
    .is("archived_at", null);
  if (error) {
    throw error;
  }

  return new Set((data ?? []).map((row) => row.id as number));
}

/** The ids an edit adds, which are the only ones that must still be active. */
function addedIds(ids: number[], held: number[] | null | undefined): number[] {
  return ids.filter((id) => !held?.includes(id));
}

export async function validateStaffOrgReferences(
  serviceClient: SupabaseClient,
  orgId: string,
  input: StaffReferenceValidationInput,
): Promise<StaffFieldErrors> {
  const fieldErrors: StaffFieldErrors = {};
  const focusAreaIds = input.focusAreaIds ? [...new Set(input.focusAreaIds)] : undefined;
  const roleIds = input.roleIds ? [...new Set(input.roleIds)] : undefined;
  const departmentIds = input.departmentIds ? [...new Set(input.departmentIds)] : undefined;
  const deptAdminIds = input.deptAdminIds ? [...new Set(input.deptAdminIds)] : undefined;

  if (input.requireFocusArea && focusAreaIds && focusAreaIds.length === 0) {
    fieldErrors.focusAreaIds = "Select at least one schedule area";
  }

  const checks: Array<Promise<void>> = [];

  if (focusAreaIds) {
    checks.push(
      fetchActiveIds(
        serviceClient,
        "focus_areas",
        orgId,
        addedIds(focusAreaIds, input.current?.focusAreaIds),
      ).then((validIds) => {
        if (addedIds(focusAreaIds, input.current?.focusAreaIds).length !== validIds.size) {
          fieldErrors.focusAreaIds = "One of these was removed. Refresh and choose again.";
        }
      }),
    );
  }

  if (roleIds) {
    checks.push(
      (async () => {
        const { data, error } = await orgDb(serviceClient, orgId)
          .query("organization_roles", (rows) =>
            rows.select("id, name, required_certification_ids"),
          )
          .is("archived_at", null)
          .in("id", roleIds);
        if (error) throw error;

        const roles = data ?? [];
        const activeRoleIds = new Set(roles.map((role) => role.id as number));
        if (addedIds(roleIds, input.current?.roleIds).some((id) => !activeRoleIds.has(id))) {
          fieldErrors.roleIds = "One of these was removed. Refresh and choose again.";
          return;
        }

        // An omitted certificationId means "unchanged", so fall back to what the
        // employee already holds rather than treating it as none.
        const effectiveCertificationId =
          input.certificationId !== undefined
            ? input.certificationId
            : (input.currentCertificationId ?? null);
        const held = [effectiveCertificationId];

        const unmet = roles.filter(
          (role) =>
            !satisfiesCertificationRequirement({
              heldIds: held,
              requiredIds: (role.required_certification_ids as number[] | null) ?? [],
            }),
        );
        if (unmet.length === 0) return;

        const certificationIds = [
          ...new Set([
            ...unmet.flatMap((role) => (role.required_certification_ids as number[] | null) ?? []),
          ]),
        ];

        const { data: certRows, error: certError } = await orgDb(serviceClient, orgId)
          .query("certifications", (rows) => rows.select("id, name, abbr"))
          .in("id", certificationIds);
        if (certError) throw certError;

        const certificationsById = new Map<number, RequirementItem>(
          (certRows ?? []).map((row) => [
            row.id as number,
            {
              id: row.id as number,
              name: row.name as string,
              abbr: (row.abbr as string | null) ?? undefined,
            },
          ]),
        );

        if (unmet.length > 0) {
          if (unmet.length === 1) {
            const role = unmet[0];
            const requirement = describeCertificationRequirement({
              requiredIds: (role.required_certification_ids as number[] | null) ?? [],
              itemsById: certificationsById,
              emptyText: "a qualifying certification",
            });
            fieldErrors.roleIds = `${role.name} requires ${requirement}`;
          } else {
            const names = unmet.map((role) => role.name as string).join(", ");
            fieldErrors.roleIds = `These roles require a qualifying certification: ${names}`;
          }
        }
      })(),
    );
  }

  if (departmentIds) {
    checks.push(
      fetchActiveIds(
        serviceClient,
        "departments",
        orgId,
        addedIds(departmentIds, input.current?.departmentIds),
      ).then((validIds) => {
        if (addedIds(departmentIds, input.current?.departmentIds).length !== validIds.size) {
          fieldErrors.departmentIds = "One of these was removed. Refresh and choose again.";
        }
      }),
    );
  }

  if (input.certificationId != null && input.certificationId !== input.currentCertificationId) {
    checks.push(
      fetchActiveIds(serviceClient, "certifications", orgId, [input.certificationId]).then(
        (validIds) => {
          if (!validIds.has(input.certificationId!)) {
            fieldErrors.certificationId = "Select a valid certification from this organization";
          }
        },
      ),
    );
  }

  if (deptAdminIds) {
    if (departmentIds && deptAdminIds.some((id) => !departmentIds.includes(id))) {
      fieldErrors.deptAdminIds = "Department admins must belong to the selected departments";
    } else {
      checks.push(
        fetchActiveIds(
          serviceClient,
          "departments",
          orgId,
          addedIds(deptAdminIds, input.current?.deptAdminIds),
        ).then((validIds) => {
          if (addedIds(deptAdminIds, input.current?.deptAdminIds).length !== validIds.size) {
            fieldErrors.deptAdminIds = "One of these was removed. Refresh and choose again.";
          }
        }),
      );
    }
  }

  await Promise.all(checks);
  return fieldErrors;
}

export const employeeEmploymentTypeSchema = z.enum(["full_time", "part_time"]);
