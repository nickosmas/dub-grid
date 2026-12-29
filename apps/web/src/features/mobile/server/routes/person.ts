import { NextResponse, type NextRequest } from "next/server";
import {
  mobilePersonResponseSchema,
  mobilePersonUpdateBodySchema,
  mobilePersonUpdateResponseSchema,
  type MobilePerson,
} from "@dubgrid/contracts";
import { updateMobileEmployeeDetailsRow } from "@dubgrid/data-access";
import { toColleagueMobilePerson } from "@dubgrid/mobile-api-core";
import { fetchMobileHiddenPeople, requireMobileAuth } from "@/features/mobile/server";
import {
  getLoginEmailChange,
  LINKED_EMAIL_OWNER_ONLY_MESSAGE,
  LINKED_EMAIL_REQUIRED_MESSAGE,
} from "@/features/employees/server/login-email";
import {
  clearFocusAreaShiftsAfterSave,
  planFocusAreaShifts,
} from "@/features/employees/server/focus-area-shifts";
import { loadMobilePersonWithAccess } from "@/features/mobile/server/person-access";
import { getEmployeeContactConflict } from "@/lib/employee-contact-conflicts";
import {
  buildStaffValidationErrorResponse,
  getStaffFieldErrorsFromZod,
  validateStaffOrgReferences,
} from "@/lib/staff-validation";
import { changedElsewhereMessage } from "@dubgrid/domain";
import { mirrorManagerRenameToAccount } from "@/features/employees/server/account-name";

export const dynamic = "force-dynamic";

function getRequestIp(req: NextRequest): string | null {
  const forwarded = req.headers?.get("x-forwarded-for") ?? null;
  if (!forwarded) {
    return null;
  }

  return forwarded.split(",")[0]?.trim() || null;
}

async function loadMobilePerson(
  serviceClient: Parameters<typeof loadMobilePersonWithAccess>[0],
  orgId: string,
  employeeId: string,
) {
  return (await loadMobilePersonWithAccess(serviceClient, orgId, employeeId))?.person ?? null;
}

function sameNumberSet(left: number[], right: number[]): boolean {
  const sortedLeft = [...left].sort((a, b) => a - b);
  const sortedRight = [...right].sort((a, b) => a - b);
  return (
    sortedLeft.length === sortedRight.length &&
    sortedLeft.every((value, index) => value === sortedRight[index])
  );
}

function employeeUpdateAuditDetails(
  currentPerson: MobilePerson,
  update: {
    firstName: string;
    lastName: string;
    phone: string;
    email: string;
    contactNotes: string;
    employmentType: "full_time" | "part_time";
    certificationId: number | null;
    focusAreaIds: number[];
    roleIds: number[];
    departmentIds: number[];
  },
) {
  const changedFields: string[] = [];
  const from: Record<string, unknown> = {};
  const to: Record<string, unknown> = {};
  const add = (field: string, before: unknown, after: unknown, changed: boolean) => {
    if (!changed) return;
    changedFields.push(field);
    from[field] = before;
    to[field] = after;
  };

  add(
    "firstName",
    currentPerson.firstName,
    update.firstName,
    currentPerson.firstName !== update.firstName,
  );
  add(
    "lastName",
    currentPerson.lastName,
    update.lastName,
    currentPerson.lastName !== update.lastName,
  );
  add("phone", currentPerson.phone, update.phone, currentPerson.phone !== update.phone);
  add("email", currentPerson.email, update.email, currentPerson.email !== update.email);
  add(
    "contactNotes",
    currentPerson.contactNotes,
    update.contactNotes,
    currentPerson.contactNotes !== update.contactNotes,
  );
  add(
    "employmentType",
    currentPerson.employmentType,
    update.employmentType,
    currentPerson.employmentType !== update.employmentType,
  );
  add(
    "certification",
    currentPerson.certificationId,
    update.certificationId,
    currentPerson.certificationId !== update.certificationId,
  );
  add(
    "focusAreas",
    currentPerson.focusAreaIds,
    update.focusAreaIds,
    !sameNumberSet(currentPerson.focusAreaIds, update.focusAreaIds),
  );
  add(
    "roles",
    currentPerson.roleIds,
    update.roleIds,
    !sameNumberSet(currentPerson.roleIds, update.roleIds),
  );
  add(
    "departments",
    currentPerson.departmentIds,
    update.departmentIds,
    !sameNumberSet(currentPerson.departmentIds, update.departmentIds),
  );

  return { changedFields, from, to };
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) {
    return auth.response;
  }

  if (!auth.permissions.canManageEmployees && !auth.permissions.canViewStaff) {
    return NextResponse.json(
      { error: "You don't have permission to view that staff profile." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  const [person, hiddenUserIds] = await Promise.all([
    loadMobilePerson(auth.serviceClient, auth.currentOrg.id, id),
    fetchMobileHiddenPeople(auth),
  ]);
  // An internal (QA) account is left out of the People list, so its profile
  // answers as if it didn't exist.
  if (!person || (person.userId && hiddenUserIds.includes(person.userId))) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  if (!auth.permissions.canManageEmployees) {
    // Self-service is owned by /profile. Keep the direct person endpoint from
    // recreating a second, sanitized view of the signed-in user's own record.
    if (person.userId === auth.user.id) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    // Someone Away is still a colleague; only the Offboarded are gone.
    if (person.status === "removed") {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    // A colleague's basic profile, an Admin's included: the same entry the
    // People list gives them.
    return NextResponse.json(
      mobilePersonResponseSchema.parse({ person: toColleagueMobilePerson(person) }),
    );
  }

  return NextResponse.json(
    mobilePersonResponseSchema.parse({
      person,
    }),
  );
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) {
    return auth.response;
  }

  if (!auth.permissions.canManageEmployees) {
    return NextResponse.json(
      { error: "You don't have permission to update staff profiles." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Couldn't read that staff update. Try again." },
      { status: 400 },
    );
  }

  const parsed = mobilePersonUpdateBodySchema.safeParse(body);
  if (!parsed.success) {
    return buildStaffValidationErrorResponse(getStaffFieldErrorsFromZod(parsed.error));
  }

  const { id } = await context.params;
  const currentPerson = await loadMobilePerson(auth.serviceClient, auth.currentOrg.id, id);
  if (!currentPerson) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }
  if (currentPerson.status === "removed") {
    return NextResponse.json({ error: "Offboarded people can't be edited." }, { status: 400 });
  }
  if (currentPerson.version !== parsed.data.expectedVersion) {
    return NextResponse.json(
      {
        error: changedElsewhereMessage("their details"),
        code: "EMPLOYEE_CONFLICT",
        person: currentPerson,
      },
      { status: 409 },
    );
  }

  // Someone with management access doesn't need at least one focus area to
  // fall back on — they can come off the schedule entirely and keep managing.
  const hasManagementAccess = currentPerson.managementDepartmentIds.length > 0;
  const referenceErrors = await validateStaffOrgReferences(auth.serviceClient, auth.currentOrg.id, {
    certificationId: parsed.data.certificationId,
    currentCertificationId: currentPerson.certificationId,
    current: currentPerson,
    departmentIds: parsed.data.departmentIds,
    focusAreaIds: parsed.data.focusAreaIds,
    requireFocusArea: !hasManagementAccess,
    roleIds: parsed.data.roleIds,
  });
  if (Object.keys(referenceErrors).length > 0) {
    return buildStaffValidationErrorResponse(referenceErrors);
  }

  const update = {
    firstName: parsed.data.firstName.trim(),
    lastName: parsed.data.lastName.trim(),
    phone: parsed.data.phone.trim(),
    email: parsed.data.email.trim(),
    contactNotes: parsed.data.contactNotes.trim(),
    employmentType: parsed.data.employmentType ?? currentPerson.employmentType,
    certificationId: parsed.data.certificationId,
    focusAreaIds: parsed.data.focusAreaIds,
    roleIds: parsed.data.roleIds,
    departmentIds: parsed.data.departmentIds,
  };
  const auditDetails = employeeUpdateAuditDetails(currentPerson, update);

  // Asked before anything is written, the login email change included (51i).
  const focusAreaShiftsPlan = await planFocusAreaShifts(auth.serviceClient, {
    orgId: auth.currentOrg.id,
    employeeId: id,
    before: currentPerson.focusAreaIds,
    after: update.focusAreaIds,
    decision: parsed.data.focusAreaShifts,
  });
  if (focusAreaShiftsPlan.refuse) {
    return NextResponse.json(focusAreaShiftsPlan.refuse, { status: 409 });
  }

  // The staff email is the sign-in email, and whoever sets it can reset the
  // password. So it changes only on the person's own profile, where both
  // addresses confirm, or through support: never from a staff record.
  if (currentPerson.userId && !update.email) {
    return buildStaffValidationErrorResponse({ email: LINKED_EMAIL_REQUIRED_MESSAGE });
  }
  if (
    getLoginEmailChange({
      userId: currentPerson.userId,
      previousEmail: currentPerson.email,
      nextEmail: update.email,
    })
  ) {
    return buildStaffValidationErrorResponse({ email: LINKED_EMAIL_OWNER_ONLY_MESSAGE });
  }

  let updatedRow;
  try {
    updatedRow = await updateMobileEmployeeDetailsRow(auth.serviceClient, {
      orgId: auth.currentOrg.id,
      employeeId: id,
      expectedVersion: parsed.data.expectedVersion,
      audit: {
        actorEmail: auth.user.email ?? null,
        actorId: auth.user.id,
        ...(auditDetails.changedFields.length > 0 ? { details: auditDetails } : {}),
        ipAddress: getRequestIp(req),
        userAgent: req.headers?.get("user-agent") ?? null,
      },
      ...update,
    });
  } catch (error) {
    const contactConflict = getEmployeeContactConflict(error);
    if (contactConflict) {
      return NextResponse.json(contactConflict, { status: 409 });
    }
    throw error;
  }

  if (!updatedRow) {
    const latestPerson = await loadMobilePerson(auth.serviceClient, auth.currentOrg.id, id);
    return NextResponse.json(
      {
        error: changedElsewhereMessage("their details"),
        code: "EMPLOYEE_CONFLICT",
        person: latestPerson ?? currentPerson,
      },
      { status: 409 },
    );
  }

  if (currentPerson.firstName !== update.firstName || currentPerson.lastName !== update.lastName) {
    await mirrorManagerRenameToAccount(auth.serviceClient, {
      userId: currentPerson.userId,
      orgId: auth.currentOrg.id,
      firstName: update.firstName,
      lastName: update.lastName,
    });
  }

  const focusAreaShiftsResult = await clearFocusAreaShiftsAfterSave(auth.serviceClient, {
    orgId: auth.currentOrg.id,
    employeeId: id,
    firstName: update.firstName,
    lastName: update.lastName,
    areas: focusAreaShiftsPlan.clear,
    actor: { id: auth.user.id, email: auth.user.email ?? null },
    ipAddress: getRequestIp(req),
    userAgent: req.headers?.get("user-agent") ?? null,
  });

  const person = await loadMobilePerson(auth.serviceClient, auth.currentOrg.id, id);
  return NextResponse.json(
    mobilePersonUpdateResponseSchema.parse({
      success: true,
      person,
      ...(focusAreaShiftsResult.notCleared
        ? { focusAreaShiftsNotCleared: focusAreaShiftsResult.notCleared }
        : {}),
    }),
  );
}
