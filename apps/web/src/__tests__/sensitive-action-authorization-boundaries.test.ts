import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(process.cwd(), "..", "..");
const apiRoot = path.join(repoRoot, "apps", "web", "src", "app", "api");
const mobileRoutesRoot = path.join(
  repoRoot,
  "apps",
  "web",
  "src",
  "features",
  "mobile",
  "server",
  "routes",
);

type Boundary = {
  policy:
    | "sensitive"
    | "conditional-sensitive"
    | "authorized-target-revocation"
    | "independent-credential"
    | "delegated";
  assertions: RegExp[];
};

/**
 * Every credential, factor, session-changing, export, and destructive account
 * or organization API entry point is named here. Adding a matching endpoint
 * without classifying its assurance boundary makes this test fail.
 */
const SENSITIVE_ENTRY_POINTS: Record<string, Boundary> = {
  "apps/web/src/app/api/account/credential-assurance/route.ts": {
    policy: "sensitive",
    assertions: [/\brequireSensitiveActionAuth\s*\(/],
  },
  "apps/web/src/app/api/account/mfa-lifecycle/route.ts": {
    policy: "delegated",
    assertions: [/sensitiveAuth:\s*adapt\(requireSensitiveActionAuth\)/],
  },
  "apps/web/src/app/api/account/sessions/route.ts": {
    policy: "sensitive",
    assertions: [/export async function DELETE[\s\S]*?\brequireSensitiveActionAuth\s*\(/],
  },
  "apps/web/src/app/api/auth/data-export/route.ts": {
    policy: "sensitive",
    assertions: [/\brequireSensitiveActionAuth\s*\(/],
  },
  "apps/web/src/app/api/auth/delete-account/route.ts": {
    policy: "sensitive",
    assertions: [/\brequireSensitiveActionAuth\s*\(/],
  },
  "apps/web/src/app/api/auth/gdpr-erase/route.ts": {
    policy: "sensitive",
    assertions: [/\brequireSensitiveActionAuth\s*\(/],
  },
  // The password check itself: it ends only the Auth session its own
  // password just created, when that sign-in is then refused (41c2).
  "apps/web/src/app/api/auth/login/route.ts": {
    policy: "independent-credential",
    assertions: [
      /\bvalidateCsrfOrigin\s*\(/,
      /checkRateLimit\(loginLimiter/,
      /const sessionId = typeof claims\.session_id === "string" \? claims\.session_id : null;/,
      /async function refuseSignIn[\s\S]*?await endUserSession\(input\.userId, input\.sessionId\)/,
      /refuseSignIn\(\{\s*userId: data\.user\.id,\s*sessionId,/,
    ],
  },
  "apps/web/src/app/api/auth/sign-out/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /if \(scope !== "local"\)[\s\S]*?\brequireSensitiveActionAuth\s*\(/,
      /recoveryCompletion && !hasFreshRecoveryProof\(auth\.claims\)[\s\S]*?\brevokeBulkSessions\s*\(/,
    ],
  },
  // Both status routes check the caller, then ask a Gridmaster for fresh
  // proof before the shared change reads or writes anyone (F-96, 51c, 51g1,
  // 51h); the revocations themselves live in the shared change below.
  // Deletes a sign-in, after fresh proof, for someone already offboarded.
  "apps/web/src/app/api/employees/delete-account/route.ts": {
    policy: "sensitive",
    assertions: [
      /\bforbidIfSandboxCookie\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bcanManageSuperAdminOnly\s*\([\s\S]*?\bdeleteUserAccountWithCleanup\s*\(/,
    ],
  },
  // Ends the moved sign-in's access to this organization only, after fresh
  // proof, through the move the app's route shares (SHARED_MOVE_EMAIL).
  "apps/web/src/app/api/employees/move-email/route.ts": {
    policy: "sensitive",
    assertions: [
      /\bforbidIfSandboxCookie\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bcanManageEmployees\s*\([\s\S]*?\bmoveStaffRecordToNewEmail\s*\(/,
    ],
  },
  // Undoes that move: reopens access, so it asks for the same proof.
  "apps/web/src/app/api/employees/move-back/route.ts": {
    policy: "sensitive",
    assertions: [
      /\bexport async function POST[\s\S]*?\bforbidIfSandboxCookie\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bcanManageEmployees\s*\([\s\S]*?\bmoveStaffRecordBack\s*\(/,
    ],
  },
  "apps/web/src/app/api/employees/status/route.ts": {
    policy: "authorized-target-revocation",
    assertions: [
      /\brequireAuthenticatedUser\s*\(/,
      /\bcanManageEmployees\s*\(/,
      /if \(isGridmaster && statusChangeNeedsFreshProof\(action\)\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*\}\s*const result = await applyStatusChange\(/,
    ],
  },
  "apps/web/src/app/api/employees/status/bulk/route.ts": {
    policy: "authorized-target-revocation",
    assertions: [
      /\brequireAuthenticatedUser\s*\(/,
      /\bcanManageEmployees\s*\(/,
      /if \(isGridmaster && statusChangeNeedsFreshProof\(action\)\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*\}[\s\S]*?await applyStatusChange\(/,
    ],
  },
  // The daily job offboards someone the day after the last day a manager with
  // the employees permission set (51g2), and starts a suspension one planned
  // (51g3), each with its manual follow-up. Only the cron secret reaches it.
  "apps/web/src/app/api/cron/return-from-away/route.ts": {
    policy: "authorized-target-revocation",
    assertions: [
      /if \(!bearerMatchesSecret\(req\.headers\.get\("authorization"\), secret\)\)/,
      /\.eq\("planned_status", "removed"\)[\s\S]*?if \(await mustKeepAccess\(db, row\)\) continue;[\s\S]*?await endOffboardedAccess\(db, \{[\s\S]*?userId: row\.user_id,/,
      // A check that fails keeps the person's access too.
      /async function mustKeepAccess\([\s\S]*?if \(!\(await isOnlySuperAdmin\(db, row\.org_id, row\.user_id\)\)\) return false;[\s\S]*?\} catch \(error\) \{[\s\S]*?\}\s*return true;/,
      // It starts a suspension a manager planned (51g3) with that Suspend's
      // follow-up, signing out only the suspended person.
      /\.eq\("planned_status", "suspended"\)[\s\S]*?await mustKeepAccess\(db, row\)\)\) continue;[\s\S]*?await endUserSessionsInOrganization\(row\.user_id, row\.org_id\);/,
    ],
  },
  "apps/web/src/app/api/gridmaster/accounts/route.ts": {
    policy: "sensitive",
    assertions: [
      /export async function POST[\s\S]*?\brequirePlatformPermission\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\.rpc\("promote_gridmaster_by_email"[\s\S]*?\.rpc\("demote_gridmaster_account"[\s\S]*?\.rpc\("set_gridmaster_account_deactivated"/,
    ],
  },
  "apps/web/src/app/api/gridmaster/audit-log/export/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) \{\s*return assurance\.response;[\s\S]*?\bfetchFilteredAuditRows\s*\(/,
    ],
  },
  // Off reaches every organization at once; turning one back on never waits.
  // A job that starts off is the reverse, and only who may delete an account starts it.
  "apps/web/src/app/api/gridmaster/platform-flags/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /if \(known\.startsOff && enabled\) \{\s*const refusal = refusePlatformAction\(auth, "people\.delete"\);\s*if \(refusal\) return refusal;/,
      /if \(enabled === Boolean\(known\.startsOff\)\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;/,
    ],
  },
  "apps/web/src/app/api/gridmaster/organizations/manage/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /const HIGH_IMPACT_ACTIONS[\s\S]*?"archiveOrganization",\s*"suspendOrganization",\s*"assignOrgRoleByEmail",[\s\S]*?HIGH_IMPACT_ACTIONS\.has\(parsed\.data\.action\) \|\|\s*\(parsed\.data\.action === "createOrganizationSetup" && parsed\.data\.input\.superAdminEmail\)\s*\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) \{\s*return assurance\.response;[\s\S]*?\.rpc\("assign_org_role_by_email"/,
    ],
  },
  // Acting as someone else needs a recent sign-in; ending never does (41d7).
  // The check starts alongside the Gridmaster check for a valid start body,
  // and its answer is awaited before the RPC.
  "apps/web/src/app/api/gridmaster/impersonation/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /const startAssurance = bodyRead\.then\(\(read\) =>\s*read\.ok && startSchema\.safeParse\(read\.body\)\.success \? requireSensitiveActionAuth\(req\) : null,\s*\);/,
      /if \(action === "start"\)[\s\S]*?const assurance = \(await startAssurance\) \?\? \(await requireSensitiveActionAuth\(req\)\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.rpc\("start_impersonation"/,
    ],
  },
  // Ending a view needs no proof, so it returns before the check.
  "apps/web/src/app/api/gridmaster/organization-view/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /requirePlatformPermission\(req, "impersonation\.view"\)[\s\S]*?const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.from\("organization_view_sessions"\)\s*\.insert\(/,
    ],
  },
  // Trial, grace, and reminder lengths decide when organizations lock.
  "apps/web/src/app/api/gridmaster/billing-policy/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.from\("platform_billing_settings"\)\s*\.update\(/,
    ],
  },
  // Locking an organization or rewriting its billing needs a recent sign-in;
  // changing a trial's length, syncing, or scheduling a cancellation never does.
  "apps/web/src/app/api/gridmaster/subscription/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?if \(\s*action === "expire_trial" \|\|\s*action === "cancel" \|\|\s*action === "override_status" \|\|\s*action === "pause_billing" \|\|\s*action === "extend_grace"\s*\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\bcancelSubscription\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/succession/route.ts": {
    policy: "sensitive",
    assertions: [
      /export async function POST[\s\S]*?\brequirePlatformPermission\(req, "team\.manage"\)[\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\.rpc\("name_platform_successor"[\s\S]*?\.rpc\("refuse_platform_succession"[\s\S]*?\.rpc\("advance_platform_succession"/,
    ],
  },
  "apps/web/src/app/api/gridmaster/team/route.ts": {
    policy: "sensitive",
    assertions: [
      /export async function POST[\s\S]*?\brequirePlatformPermission\(req, "team\.manage"\)[\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\baddMember\s*\([\s\S]*?\.rpc\("set_gridmaster_account_deactivated"[\s\S]*?\.rpc\("set_platform_team_access"[\s\S]*?\.rpc\("revoke_platform_role"/,
    ],
  },
  "apps/web/src/app/api/gridmaster/password-reset/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\.resetPasswordForEmail\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /\bsyncLinkedLoginEmail\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/security/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /\bendPersonSession\s*\(/,
      /\bclearLoginLock\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/staff/[employeeId]/history/export/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\bloadPersonHistory\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/history/export/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\bloadPersonHistory\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/two-factor-reset/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /\bresetPersonTwoFactor\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/internal/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.update\(\{ is_internal:/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/force-logout/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /force_logout_user/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/terminate/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /terminate_user_account/,
      /endUserSessions\(userId\)/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/[userId]/reinstate/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /reinstate_user_account/,
    ],
  },
  "apps/web/src/app/api/gridmaster/messages/route.ts": {
    policy: "sensitive",
    assertions: [/\brequirePlatformPermission\s*\(/, /\brequireSensitiveActionAuth\s*\(/],
  },
  "apps/web/src/app/api/gridmaster/data-requests/[requestId]/copy/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /writeGridmasterAuditLog\([\s\S]*?\breturn dataCopyResponse\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/data-requests/[requestId]/erase/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /\brefuseErasure\s*\([\s\S]*?\berasePerson\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/legal-holds/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bmayHandleHold\s*\([\s\S]*?\bstartLegalHold\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/legal-holds/[holdId]/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bmayHandleHold\s*\([\s\S]*?\bendLegalHold\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/legal-holds/[holdId]/records/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bmayHandleHold\s*\([\s\S]*?\bbuildHoldRecords\s*\([\s\S]*?\blogLegalHold\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/delete/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /\breadUnusedAccounts\s*\([\s\S]*?\bdeleteUserAccountWithCleanup\s*\(/,
    ],
  },
  "apps/web/src/app/api/gridmaster/users/route.ts": {
    // Deactivation signs the person out everywhere, so it needs fresh proof
    // like the other account actions (F-80), and refuses a Gridmaster target.
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\(/,
      /\brequireSensitiveActionAuth\s*\(/,
      /\bloadPersonTarget\s*\(/,
      /if \(deactivate\) \{[\s\S]*?endUserSessions\(userId\)/,
    ],
  },
  "apps/web/src/app/api/invitations/register/route.ts": {
    policy: "independent-credential",
    assertions: [
      /\bvalidateCsrfOrigin\s*\(/,
      /checkRateLimit\(inviteRegisterIpLimiter/,
      /checkRateLimit\(\s*inviteRegisterTokenLimiter/,
      /checkRateLimit\(emailTargetLimiter/,
      /\.eq\("token", token\)[\s\S]*?\.gt\("expires_at"[\s\S]*?\.is\("accepted_at", null\)[\s\S]*?\.is\("revoked_at", null\)/,
      /if \(invitedEmail !== email\)/,
    ],
  },
  "apps/web/src/app/api/mobile/v1/auth/sign-out/route.ts": {
    policy: "delegated",
    assertions: [/export \{ POST \} from "@\/features\/mobile\/server\/routes\/auth-sign-out"/],
  },
  "apps/web/src/app/api/mobile/v1/profile/credential-assurance/route.ts": {
    policy: "delegated",
    assertions: [
      /export \{ POST \} from "@\/features\/mobile\/server\/routes\/credential-assurance"/,
    ],
  },
  "apps/web/src/app/api/mobile/v1/profile/mfa-lifecycle/route.ts": {
    policy: "delegated",
    assertions: [/export \{ POST \} from "@\/features\/mobile\/server\/routes\/mfa-lifecycle"/],
  },
  "apps/web/src/app/api/mobile/v1/profile/sessions/route.ts": {
    policy: "delegated",
    assertions: [
      /export \{ DELETE, GET \} from "@\/features\/mobile\/server\/routes\/profile-sessions"/,
    ],
  },
  "apps/web/src/app/api/organizations/access/route.ts": {
    policy: "authorized-target-revocation",
    assertions: [
      /export async function DELETE[\s\S]*?\brequirePrivilegedActor\s*\(/,
      /export async function DELETE[\s\S]*?endUserSessionsInOrganization\(userId, orgId\)/,
      // Their staff record is offboarded after the membership, by the shared change (51k).
      /export async function DELETE[\s\S]*?if \(!updatedMembership\)[\s\S]*?await offboardRemovedMember\(/,
      // A Gridmaster's removal needs fresh proof before the membership is read (F-96).
      /export async function DELETE[\s\S]*?if \(allowed\.isGridmaster\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*\}\s*const currentUser = await fetchOrganizationUser/,
      // A role change or a grant needs fresh proof from anyone, a Gridmaster's
      // every change too (F-249).
      /if \(\s*allowed\.isGridmaster \|\|\s*roleChanged \|\|\s*grantsAdminPermission\(currentUser\.adminPermissions, nextPermissions\)\s*\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.rpc\("change_user_role"/,
    ],
  },
  // A Gridmaster can invite any address to any organization, up to Super
  // Admin, so its invitations need fresh proof (41d4, F-59).
  "apps/web/src/app/api/organizations/invitations/create/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /if \(await actsForThePlatform\(serviceClient, user\.id\)\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.rpc\("send_invitation"/,
    ],
  },
  "apps/web/src/app/api/organizations/invitations/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /\(roleChanged \|\| emailChanged \|\| scopeChanged\) &&\s*\(await actsForThePlatform\(getServiceClient\(\), user\.id\)\)\s*\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.update\(/,
      /parsed\.data\.action === "replace_access" &&\s*\(await actsForThePlatform\(serviceClient, user\.id\)\)\s*\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*\}\s*const targetLimit[\s\S]*?"replace_pending_invitation_access"/,
      // Neither resend nor replacement hands the new token back to the caller.
      /^(?![\s\S]*\btoken: replacement\.token,\s*expiresAt)(?![\s\S]*invitation: latestInvitation,\s*token,)/,
    ],
  },
  // Which departments a person manages is a grant (41d3, F-68).
  "apps/web/src/app/api/organizations/app-only-user/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /if \(scopeChanged && \(await readLivePlatformAccess\(serviceClient, user\.id\)\)\.length > 0\) \{\s*const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.update\(membershipUpdate\)/,
    ],
  },
  "apps/web/src/app/api/organizations/role-change/route.ts": {
    policy: "sensitive",
    assertions: [
      /const assurance = await requireSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\.rpc\("change_user_role"/,
    ],
  },
  // The organization's data as a ZIP, for its Super Admin, after fresh proof (F-203).
  "apps/web/src/app/api/organizations/export/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequireOrgPermissions\s*\([\s\S]*?permissions\.isSuperAdmin[\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bbuildOrganizationArchive\s*\(/,
    ],
  },
  // The same ZIP for DubGrid support, after fresh proof, audited (F-203).
  "apps/web/src/app/api/gridmaster/organizations/export/route.ts": {
    policy: "sensitive",
    assertions: [
      /\brequirePlatformPermission\s*\([\s\S]*?\brequireSensitiveActionAuth\s*\([\s\S]*?\bbuildOrganizationArchive\s*\([\s\S]*?\bwriteGridmasterAuditLog\s*\(/,
    ],
  },
  // Deletes accounts nobody can use, only once someone turned it on (73i). Each
  // is checked again right before it goes; only the cron secret reaches it.
  "apps/web/src/app/api/cron/delete-unused-accounts/route.ts": {
    policy: "authorized-target-revocation",
    assertions: [
      /if \(!bearerMatchesSecret\(req\.headers\.get\("authorization"\), secret\)\)/,
      /if \(!\(await isSwitchedOn\("cron_unused_accounts"\)\)\) \{\s*return/,
      /if \(!account \|\| !isDue\(account, started\)\) continue;\s*await deleteUserAccountWithCleanup\(/,
    ],
  },
  // Deletes organizations archived 90 days ago and the accounts they leave
  // with no organization; only the cron secret reaches it (F-203).
  "apps/web/src/app/api/cron/purge-archived-organizations/route.ts": {
    policy: "authorized-target-revocation",
    assertions: [
      /if \(!bearerMatchesSecret\(req\.headers\.get\("authorization"\), secret\)\)/,
      /if \(await isAccountHeld\(db, userId\)\) continue;\s*if \(await isOrphanAccount\(db, userId\)\) \{\s*await deleteUserAccountWithCleanup\(/,
    ],
  },
  "apps/web/src/app/api/organizations/delete/route.ts": {
    policy: "sensitive",
    assertions: [/\brequireOrgPermissions\s*\(/, /\brequireSensitiveActionAuth\s*\(/],
  },
  "apps/web/src/app/api/people/change-requests/[id]/route.ts": {
    policy: "conditional-sensitive",
    assertions: [
      /parsed\.data\.action === "approve" && pendingRequest\.type === "account_deletion"[\s\S]*?\brequireSensitiveActionAuth\s*\(/,
    ],
  },
};

const MOBILE_DELEGATES: Record<string, RegExp[]> = {
  // Sign-in ends a session, so it lands here, but a sensitive-action gate would
  // be incoherent on the endpoint that mints the caller's first token. What
  // makes it safe instead is the narrowness of the ending: the only session it
  // can reach is the one it just created for this request, named by the token
  // it just minted, and it is ended only when the client has stopped waiting,
  // in place of returning those tokens to anyone (F-78).
  "apps/web/src/features/mobile/server/routes/auth-login.ts": [
    /if \(clientHasGoneAway\(req, startedAt\)\) \{[\s\S]*?discardSession\(payload\.session\.accessToken\)[\s\S]*?status: 504/,
    /const verified = await verifyAccessToken\(accessToken\);[\s\S]*?endUserSession\(verified\.userId, verified\.sessionId\)/,
  ],
  // Suspending ends the suspended person's sessions, never the caller's, and
  // only after the core has checked canManageEmployees and the guards (51c).
  // Gridmasters can't reach mobile, so no fresh-proof step is owed.
  "apps/web/src/features/mobile/server/routes/people-status.ts": [
    /endAccess: async \(serviceClient, \{ userId, orgId \}\) => \{\s*try \{\s*await endUserSessionsInOrganization\(userId, orgId\);/,
  ],
  "apps/web/src/features/mobile/server/routes/auth-sign-out.ts": [
    /requireAssuredCaller[\s\S]*?\brequireMobileSensitiveActionAuth\s*\(/,
    /recoveryCompletion\s*\?\s*await requireRecoveryCaller\(req\)\s*:\s*await requireAssuredCaller\(req\)/,
    /!hasFreshRecoveryProof\(verified\.claims\)/,
  ],
  "apps/web/src/features/mobile/server/routes/credential-assurance.ts": [
    /\brequireMobileSensitiveActionAuth\s*\(/,
  ],
  "apps/web/src/features/mobile/server/routes/mfa-lifecycle.ts": [
    /sensitiveAuth:\s*\(req\) => requireMobileSensitiveActionAuth\(req\)/,
  ],
  // Approving an account deletion ends a sign-in, so the approval needs proof.
  "apps/web/src/features/mobile/server/routes/profile-change-requests.ts": [
    /pending\.type === "account_deletion"[\s\S]*?if \(parsed\.data\.action === "approve"\) \{\s*const assurance = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;/,
  ],
  // Move to a new email from the app: fresh proof, then the staff permission,
  // then the same shared move as web, which ends only the moved sign-in's
  // access to this organization.
  "apps/web/src/features/mobile/server/routes/person-move-email.ts": [
    /const auth = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in auth\) return auth\.response;\s*if \(!auth\.permissions\.canManageEmployees\)[\s\S]*?\bmoveStaffRecordToNewEmail\s*\(/,
  ],
  "apps/web/src/features/mobile/server/routes/person-move-back.ts": [
    /export async function POST[\s\S]*?const auth = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in auth\) return auth\.response;\s*if \(!auth\.permissions\.canManageEmployees\)[\s\S]*?\bmoveStaffRecordBack\s*\(/,
  ],
  "apps/web/src/features/mobile/server/routes/profile-sessions.ts": [
    /export async function DELETE[\s\S]*?\brequireMobileSensitiveActionAuth\s*\(/,
  ],
  // Granting authority needs fresh proof (F-249): a role change, or turning a
  // permission on, before anything is written.
  "apps/web/src/features/mobile/server/routes/person-permissions.ts": [
    /if \(grantsAdminPermission\(current, next\)\) \{\s*const assurance = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*\}[\s\S]*?rpc\(\s*"update_member_admin_permissions"[\s\S]*?p_admin_permissions: next,/,
  ],
  "apps/web/src/features/mobile/server/routes/person-org-role.ts": [
    /const assurance = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;[\s\S]*?\bchangeMobileMembershipOrgRole\s*\(/,
  ],
  "apps/web/src/features/mobile/server/routes/person-management-access.ts": [
    /if \(loaded\.membership\.org_role !== parsed\.data\.orgRole\) \{[\s\S]*?const assurance = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*const outcome = await changeMobileMembershipOrgRole\(/,
  ],
  "apps/web/src/features/mobile/server/routes/management-user.ts": [
    /if \(managementUser\.orgRole !== parsed\.data\.orgRole\) \{\s*const assurance = await requireMobileSensitiveActionAuth\(req\);\s*if \("response" in assurance\) return assurance\.response;\s*(?:\/\/[^\n]*\s*)*const outcome = await changeMobileMembershipOrgRole\(/,
  ],
};

// The one status change both status routes run (51h): who it signs out and when.
const SHARED_STATUS_CHANGE = "apps/web/src/features/employees/server/status-change.ts";
const SHARED_STATUS_CHANGE_ASSERTIONS: RegExp[] = [
  // Taking a staff record out, suspending it or planning it away needs a
  // Gridmaster's fresh proof; bringing someone back doesn't.
  /export function statusChangeNeedsFreshProof\(action: StatusChangeAction\): boolean \{\s*return \(\s*action === "deactivate" \|\|\s*action === "remove" \|\|\s*action === "suspend" \|\|\s*action === "setPlannedChange"\s*\);/,
  // Removal signs the person out everywhere; marking inactive (Away) doesn't
  // (51a), and nor does setting a last day, until the day after it (51g2).
  /if \(action === "remove" && !planning\) \{\s*await endOffboardedAccess\(serviceClient, \{[\s\S]*?userId: currentEmployee\.userId,/,
  // Offboarding and Restore change the membership whoever acts (51k), so an
  // Admin never reaches a Super Admin: the tier guard runs before any write.
  /if \(\s*\(offboarding \|\| restoring \|\| suspending \|\| reinstating \|\| replacingPlan\) &&\s*!isGridmaster &&\s*!isSuperAdmin &&\s*currentEmployee\.userId\s*\) \{[\s\S]*?if \(!canOffboardAtTier\(actor, targetMembership\?\.org_role\)\) \{[\s\S]*?\{ status: 403 \}[\s\S]*?\.query\("employees", \(rows\) => rows\.update\(update\)\)/,
  // Suspension signs only the suspended person out (51c), and only once
  // it starts: a planned one (51g3) waits for the daily job.
  /if \(action === "suspend" && !planning && currentEmployee\.userId\) \{\s*try \{\s*await endUserSessionsInOrganization\(currentEmployee\.userId, orgId\);/,
];

// The move both move-email routes run: it refuses the caller's own record and
// ends access only after the version-guarded write has moved the record.
const SHARED_MOVE_EMAIL = "apps/web/src/features/employees/server/move-email.ts";
const SHARED_MOVE_EMAIL_ASSERTIONS: RegExp[] = [
  /if \(previousUserId === actor\.id\) \{\s*return refuse\("Change your own email on your profile\.", 403\);/,
  /\.eq\("version", expectedVersion\)[\s\S]*?if \(!movedRow\)[\s\S]*?await endAccessInOrganization\(serviceClient, \{\s*orgId,\s*userId: previousUserId,/,
];

// Also catches a file by what it changes, not only by the gate it calls, so a
// credential or authority change without a gate is found rather than missed:
// password-reset sends, Gridmaster role changes, provider-session endings and
// the account-deletion and sign-in-email helpers (41b3). It reads route files
// and mobile handlers only, so a new helper that makes such a change belongs
// in this list.
const sensitiveSourceMarker =
  /\b(?:requireSensitiveActionAuth|requireMobileSensitiveActionAuth|revokeAllUserSessions|endOffboardedAccess|revokeOtherUserSessions|revokeUserSessionForUser|endUserSessionsInOrganization|endUserSessions?|resetPasswordForEmail|deleteUserAccountWithCleanup|syncLinkedLoginEmail|applyStatusChange)\s*\(|auth\.admin\.(?:createUser|updateUserById|deleteUser|signOut)\s*\(|gdpr_erase_user_data|force_logout_user|promote_gridmaster_by_email|demote_gridmaster_account|set_gridmaster_account_deactivated|assign_org_role_by_email|change_user_role|send_invitation|replace_pending_invitation_access/;
const delegatedSensitivePath =
  /\/(?:(?:account|mobile\/v1\/profile)\/(?:credential-assurance|mfa-lifecycle|sessions)|mobile\/v1\/auth\/sign-out)\/route\.ts$/;

function collectRouteHandlers(root: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(root)) {
    const entryPath = path.join(root, entry);
    if (statSync(entryPath).isDirectory()) files.push(...collectRouteHandlers(entryPath));
    else if (entry === "route.ts") files.push(entryPath);
  }
  return files;
}

function relativePath(filePath: string): string {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

describe("sensitive action authorization boundaries", () => {
  const candidates = collectRouteHandlers(apiRoot)
    .map(relativePath)
    .filter((filePath) => {
      const source = readFileSync(path.join(repoRoot, filePath), "utf8");
      return sensitiveSourceMarker.test(source) || delegatedSensitivePath.test(filePath);
    })
    .sort();

  it("classifies every credential, factor, session-changing, export, or destructive entry point", () => {
    expect(candidates).toEqual(Object.keys(SENSITIVE_ENTRY_POINTS).sort());
  });

  it("keeps every classified entry point behind its declared policy", () => {
    const failures = Object.entries(SENSITIVE_ENTRY_POINTS).flatMap(([filePath, boundary]) => {
      const source = readFileSync(path.join(repoRoot, filePath), "utf8");
      return boundary.assertions
        .filter((assertion) => !assertion.test(source))
        .map((assertion) => ({ filePath, policy: boundary.policy, assertion: assertion.source }));
    });

    expect(failures).toEqual([]);
  });

  it("keeps the shared status change's sign-outs where the status routes expect them", () => {
    const source = readFileSync(path.join(repoRoot, SHARED_STATUS_CHANGE), "utf8");
    expect(
      SHARED_STATUS_CHANGE_ASSERTIONS.filter((assertion) => !assertion.test(source)).map(
        (assertion) => assertion.source,
      ),
    ).toEqual([]);
  });

  it("keeps the shared move's checks ahead of the access it ends", () => {
    const source = readFileSync(path.join(repoRoot, SHARED_MOVE_EMAIL), "utf8");
    expect(
      SHARED_MOVE_EMAIL_ASSERTIONS.filter((assertion) => !assertion.test(source)).map(
        (assertion) => assertion.source,
      ),
    ).toEqual([]);
  });

  it("classifies every mobile handler that makes such a change", () => {
    const handlers = readdirSync(mobileRoutesRoot)
      .filter((entry) => entry.endsWith(".ts") && !entry.endsWith(".test.ts"))
      .map((entry) => relativePath(path.join(mobileRoutesRoot, entry)))
      .filter((filePath) =>
        sensitiveSourceMarker.test(readFileSync(path.join(repoRoot, filePath), "utf8")),
      )
      .sort();

    expect(handlers).toEqual(Object.keys(MOBILE_DELEGATES).sort());
  });

  it("keeps mobile re-exports delegated to handlers with equivalent assurance", () => {
    const failures = Object.entries(MOBILE_DELEGATES).flatMap(([filePath, assertions]) => {
      const source = readFileSync(path.join(repoRoot, filePath), "utf8");
      return assertions
        .filter((assertion) => !assertion.test(source))
        .map((assertion) => ({ filePath, assertion: assertion.source }));
    });

    expect(failures).toEqual([]);
  });
});
