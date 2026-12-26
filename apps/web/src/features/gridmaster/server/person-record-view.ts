import { platformRoleCan, type PlatformTeamRole } from "@dubgrid/authz";
import type { GridmasterPersonRecord } from "../person-record";

/**
 * The parts of a person's record one team role needs. Each part is dropped here,
 * on the server, so nothing a role may not see reaches its browser.
 */
export function personRecordFor(
  role: PlatformTeamRole,
  record: GridmasterPersonRecord,
): GridmasterPersonRecord {
  const seesStaffRecord = platformRoleCan(role, "people.record.read");
  const seesAccess = platformRoleCan(role, "people.access.manage");
  const seesCompliance = platformRoleCan(role, "compliance.read");
  const seesInvitations = platformRoleCan(role, "invitations.manage");
  return {
    ...record,
    profile:
      record.profile && !seesCompliance
        ? { ...record.profile, termsVersion: null, termsAcceptedAt: null }
        : record.profile,
    termsAcceptances: seesCompliance ? record.termsAcceptances : [],
    cookieConsents: seesCompliance ? record.cookieConsents : [],
    security: seesAccess ? record.security : null,
    sessions: seesAccess ? record.sessions : null,
    organizations: record.organizations.map((organization) => ({
      ...organization,
      membership:
        organization.membership && !seesAccess
          ? { ...organization.membership, adminPermissions: null }
          : organization.membership,
      employees: seesStaffRecord ? organization.employees : [],
      invitations: seesInvitations ? organization.invitations : [],
    })),
  };
}
