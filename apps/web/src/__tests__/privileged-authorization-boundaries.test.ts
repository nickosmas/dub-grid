import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(process.cwd(), "..", "..");
const webSourceRoot = path.join(repoRoot, "apps", "web", "src");

const serviceAccess =
  /from\s+["']@\/lib\/supabase-service["']|\bgetSupabaseSecretKey\b|\bSUPABASE_SERVICE_ROLE_KEY\b/;
const canonicalPrivilegedAuthorization =
  /\b(?:requireOrgPermissions|requirePlatformPermission|canManageEmployees)\s*\(/;

const INDEPENDENTLY_AUTHENTICATED_ROUTES: Record<string, string> = {
  "apps/web/src/app/api/auth/login/route.ts":
    "Password verification, CSRF, and rate limits authenticate the public credential exchange.",
  "apps/web/src/app/api/calendar/feed/[token]/route.ts":
    "The opaque feed token is the credential and every read rechecks its live user, org, membership, and employee scope.",
  "apps/web/src/app/api/consent/route.ts":
    "Public consent capture is CSRF-protected; service access only attributes a verified optional account.",
  "apps/web/src/app/api/cron/expire-requests/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/return-from-away/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/prune-notifications/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/push-receipts/route.ts": "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/delete-unused-accounts/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/remove-old-details/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/purge-archived-organizations/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/sandbox-cleanup/route.ts":
    "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/cron/trial-expiry/route.ts": "CRON_SECRET authenticates this system job.",
  "apps/web/src/app/api/health/route.ts": "The public liveness probe returns no tenant data.",
  "apps/web/src/app/api/invitations/accept-while-locked-out/route.ts":
    "The live invitation token, CSRF protection, rate limits and the locked-out check in 152 authorize acceptance.",
  "apps/web/src/app/api/invitations/lookup/route.ts":
    "The live invitation token authorizes the bounded lookup.",
  "apps/web/src/app/api/invitations/register/route.ts":
    "The live invitation token, CSRF protection, and rate limits authorize registration.",
  "apps/web/src/app/api/stripe/webhook/route.ts":
    "Stripe signature verification authenticates the raw webhook payload.",
  "apps/web/src/app/api/team-invitation/route.ts":
    "The live team invitation token, CSRF protection and rate limits authorize the first password.",
};

const AUTHENTICATED_SCOPED_ROUTES: Record<string, string> = {
  "apps/web/src/app/api/platform-messages/route.ts":
    "The caller's verified session names the organization and role a message must match.",
  "apps/web/src/app/api/account/change-requests/[id]/route.ts":
    "The authenticated user ID owns the account request.",
  "apps/web/src/app/api/account/mfa-status/route.ts":
    "The authenticated user ID scopes the MFA status row.",
  "apps/web/src/app/api/account/logout-cleanup/route.ts":
    "Ends only the verified Gridmaster's own sessions through their own token; the service role writes the audit row.",
  "apps/web/src/app/api/notifications/bulk/route.ts":
    "The authenticated user ID and the verified token's organization scope the caller's own notifications.",
  "apps/web/src/app/api/notifications/search/route.ts":
    "In a test sandbox, the authenticated user ID and their own sandbox scope the caller's notifications.",
  "apps/web/src/app/api/account/permissions/route.ts":
    "The authenticated user ID and live membership query build the returned permission context.",
  "apps/web/src/app/api/account/profile/contact-check/route.ts":
    "Reads only for the caller: their own staff records, by their verified user id.",
  "apps/web/src/app/api/account/profile/route.ts":
    "The authenticated user ID owns the global profile and employee lookup.",
  "apps/web/src/app/api/account/sessions/route.ts":
    "The authenticated user ID owns every listed or revoked session.",
  "apps/web/src/app/api/auth/data-export/route.ts":
    "Fresh authentication and the authenticated user ID scope the export.",
  "apps/web/src/app/api/auth/delete-account/route.ts":
    "Fresh authentication and the authenticated user ID scope account deletion.",
  "apps/web/src/app/api/auth/gdpr-erase/route.ts":
    "Fresh authentication and the authenticated user ID scope erasure.",
  "apps/web/src/app/api/calendar/route.ts":
    "The linked-calendar helper rechecks live user, org, membership, and employee ownership.",
  "apps/web/src/app/api/organization/access-status/route.ts":
    "The recovery endpoint returns only the caller's current organization gate state.",
  "apps/web/src/app/api/organizations/role-change/route.ts":
    "The user-scoped RPC enforces live authorization; service access only records its successful result.",
};

const DELEGATED_SERVICE_HELPERS: Record<string, string> = {
  "apps/web/src/features/gridmaster/server/job-runs.ts":
    "Wraps the scheduled jobs, each authenticated by CRON_SECRET, and records nothing for a refused call.",
  "apps/web/src/lib/email-deliveries.ts":
    "Records what the server sent; the Resend webhook checks its signature before calling it.",
  "apps/web/src/lib/platform-impact.ts":
    "Runs after a Gridmaster route has admitted the caller; counts and records only that caller's own changes.",
  "apps/web/src/app/api/employees/shared.ts": "Central live employee-management authorization.",
  "apps/web/src/app/api/gridmaster/_lib/legal-holds.ts":
    "the legal hold routes authorize the caller before anything is logged",
  "apps/web/src/app/api/gridmaster/_lib/notes.ts":
    "the private notes routes authorize the caller before anything is logged",
  "apps/web/src/app/api/gridmaster/_lib/audit.ts":
    "Called only after Gridmaster route authorization.",
  "apps/web/src/app/api/gridmaster/_lib/impersonation-notice.ts":
    "Called only after Gridmaster route authorization, for the caller's own session row.",
  "apps/web/src/app/api/shared/permissions.ts": "Central live organization authorization.",
  "apps/web/src/app/api/shared/schedule.ts":
    "Receives the authorized org and service client from routes.",
  "apps/web/src/features/account/server/calendar-subscription.ts":
    "Rechecks live user, org, membership, employee, and token ownership.",
  "apps/web/src/features/account/server/known-devices.ts":
    "Reads and writes only the authenticated user's own known-device rows, keyed by the verified user ID.",
  "apps/web/src/features/account/server/mfa-lifecycle.ts":
    "Drops only the authenticated user's own unfinished two-factor setup, keyed by the verified user ID, after reading that it is still unverified.",
  "apps/web/src/features/account/server/mfa-reenroll.ts":
    "Reads and clears only the authenticated user's own two-factor re-enrollment flag, keyed by the verified user ID.",
  "apps/web/src/features/account/server/preferences.ts":
    "Scopes preferences to the authenticated user ID.",
  "apps/web/src/features/account/server/profile.ts":
    "Scopes profile operations to the authenticated user ID.",
  "apps/web/src/features/account/server/security-alerts.ts":
    "Reads only the authenticated user's own session rows by the verified session ID.",
  "apps/web/src/features/account/server/sessions.ts":
    "Scopes session operations to the authenticated user ID.",
  "apps/web/src/features/account/server/terms.ts":
    "Scopes acceptance to the authenticated user ID.",
  "apps/web/src/features/employees/server/move-email.ts":
    "Runs only after a move-email route's fresh proof and staff permission check, for that route's organization and one employee in it.",
  "apps/web/src/features/employees/server/move-back.ts":
    "Runs only after a move-back route's staff permission check, with fresh proof for the write, for that route's organization and one employee in it.",
  "apps/web/src/features/employees/server/status-change.ts":
    "Runs only after a status route's live canManageEmployees check, for that route's effective organization and one employee in it.",
  "apps/web/src/features/employees/server/suspension-notice.ts":
    "Runs after a status route has authorized and committed the suspension; reads only that person's account email and their organization's name.",
  "apps/web/src/features/notifications/server/events.ts":
    "Receives an authenticated actor and event-owned organization identifiers.",
  "apps/web/src/features/notifications/server/sandbox-inbox.ts":
    "The notification routes pass the verified user ID and the sandbox their session owns.",
  "apps/web/src/features/notifications/server/sender.ts":
    "Internal notification delivery receives already-authorized recipients and events.",
  "apps/web/src/features/organization/server/invitation-delivery.ts":
    "Reads the organization name for an invitation the calling route has already authorized.",
  "apps/web/src/lib/analytics.ts":
    "Called after organization authorization with an effective org ID.",
  "apps/web/src/features/account/server/domain-reminder.ts":
    "Runs past the generic answer of a rate-limited public route; calls only the service-role lookup of the address's own organizations, to email that address.",
  "apps/web/src/lib/api-auth.ts": "Owns verified request and live Gridmaster authorization.",
  "apps/web/src/lib/auth/revocation.ts":
    "Internal revocation helper writes the token cutoff first, then deletes only the verified session or user's tracked rows.",
  "apps/web/src/lib/auth/security-audit.ts":
    "Server-only best-effort writer accepts only the closed, secret-free security event contract.",
  "apps/web/src/lib/auth/session-sign-out.ts":
    "Reads only to confirm a verified caller's claimed host-organization refusal (the organization, the caller's own membership, the session's prior refusal) before recording it.",
  "apps/web/src/lib/audit/authorize.ts":
    "Delegates to canonical organization or Gridmaster authorization.",
  "apps/web/src/lib/audit/invitation.ts":
    "Writes an invitation audit row for an org and actor the calling route has already authorized.",
  "apps/web/src/lib/sentry-switch.ts":
    "server-only read of the error reporting switch's own row, by a fixed key and with no caller input",
  "apps/web/src/lib/feature-flags.ts":
    "Resolves global flags for a verified user or public default.",
  "apps/web/src/lib/org-lookup.ts":
    "Internal organization discovery used by authenticated entry flows.",
  "apps/web/src/lib/organization-view-request.ts":
    "Confirms a view-only look against its session row for a caller already authenticated.",
  "apps/web/src/lib/payments-return.ts":
    "Moves billing deadlines for the platform switch route, after its features.manage check.",
  "apps/web/src/lib/server/history-references.ts":
    "Receives an authorized effective org ID from the settings route and answers only whether a past record names one item.",
  "apps/web/src/lib/server/schedule-draft-safety.ts":
    "Receives an authorized effective org ID from schedule mutation routes.",
  "apps/web/src/lib/stripe.ts":
    "Internal billing helper called after billing authorization or a signed webhook.",
  "apps/web/src/lib/supabase-admin-users.ts":
    "Internal auth-directory helper called after employee-management authorization.",
  "apps/web/src/lib/supabase-keys.ts":
    "Server-only environment accessor for the service credential.",
  "apps/web/src/lib/supabase-service.ts": "The single server-only service-client factory.",
  "apps/web/src/proxy.ts":
    "Uses service access only for bounded navigation and organization gate checks.",
};

function collectSourceFiles(root: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(root)) {
    const entryPath = path.join(root, entry);
    if (statSync(entryPath).isDirectory()) {
      files.push(...collectSourceFiles(entryPath));
    } else if (/\.(?:ts|tsx)$/.test(entry) && !/\.test\.(?:ts|tsx)$/.test(entry)) {
      files.push(entryPath);
    }
  }
  return files;
}

function relativePath(filePath: string): string {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

function isStepFourMobilePath(filePath: string): boolean {
  return (
    filePath.startsWith("apps/web/src/app/api/mobile/v1/") ||
    filePath.startsWith("apps/web/src/features/mobile/")
  );
}

describe("privileged service-role authorization boundaries", () => {
  const privilegedFiles = collectSourceFiles(webSourceRoot)
    .map(relativePath)
    .filter((filePath) => !isStepFourMobilePath(filePath))
    .filter((filePath) => serviceAccess.test(readFileSync(path.join(repoRoot, filePath), "utf8")));

  it("classifies every non-mobile service-role access path", () => {
    const unclassified = privilegedFiles.filter((filePath) => {
      const source = readFileSync(path.join(repoRoot, filePath), "utf8");
      if (filePath.endsWith("/route.ts")) {
        return (
          !canonicalPrivilegedAuthorization.test(source) &&
          !(filePath in INDEPENDENTLY_AUTHENTICATED_ROUTES) &&
          !(filePath in AUTHENTICATED_SCOPED_ROUTES)
        );
      }
      return !(filePath in DELEGATED_SERVICE_HELPERS);
    });

    expect(unclassified).toEqual([]);
  });

  it("keeps every exception exact and removes stale classifications", () => {
    const known = new Set(privilegedFiles);
    const routeExceptions = {
      ...INDEPENDENTLY_AUTHENTICATED_ROUTES,
      ...AUTHENTICATED_SCOPED_ROUTES,
    };
    const missing = [
      ...Object.keys(routeExceptions),
      ...Object.keys(DELEGATED_SERVICE_HELPERS),
    ].filter((filePath) => !known.has(filePath));
    const staleRouteExceptions = Object.keys(routeExceptions).filter((filePath) => {
      if (!known.has(filePath)) return false;
      return canonicalPrivilegedAuthorization.test(
        readFileSync(path.join(repoRoot, filePath), "utf8"),
      );
    });
    const unexpectedHelpers = privilegedFiles.filter(
      (filePath) => !filePath.endsWith("/route.ts") && !(filePath in DELEGATED_SERVICE_HELPERS),
    );

    expect({ missing, staleRouteExceptions, unexpectedHelpers }).toEqual({
      missing: [],
      staleRouteExceptions: [],
      unexpectedHelpers: [],
    });
  });

  it("keeps delegated tenant and Gridmaster guards live rather than claim-only", () => {
    const employeeGuard = readFileSync(
      path.join(repoRoot, "apps/web/src/app/api/employees/shared.ts"),
      "utf8",
    );
    const liveAccess = readFileSync(
      path.join(repoRoot, "apps/web/src/lib/platform-team.ts"),
      "utf8",
    );
    const gridmasterGuard = readFileSync(
      path.join(repoRoot, "apps/web/src/lib/api-auth.ts"),
      "utf8",
    );

    expect(employeeGuard).toMatch(
      /query\("organization_memberships"[\s\S]*?\.is\("archived_at", null\)/,
    );
    expect(employeeGuard).toMatch(/from\("organizations"\)[\s\S]*?\.is\("archived_at", null\)/);
    expect(employeeGuard).toMatch(/adminPerms\?\.canManageEmployees === true/);
    expect(gridmasterGuard).toMatch(
      /function requirePlatformPermission[\s\S]*?await readCallerAccess\([\s\S]*?function readCallerAccess[\s\S]*?await readLivePlatformAccess\(/,
    );
    expect(liveAccess).toMatch(
      /from\("platform_leads"\)[\s\S]*?function readAccess[\s\S]*?readPlatformLead\(serviceClient, userId\)[\s\S]*?from\("platform_role_assignments"\)[\s\S]*?if \(lead\) return/,
    );
  });
});
