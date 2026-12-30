import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { PlatformPermission } from "@dubgrid/authz";
import { API_ERRORS } from "@dubgrid/client-errors";
import type { DbOrganization } from "@dubgrid/db-types";
import { storedOrganizationLabel } from "@dubgrid/domain";
import {
  platformRpcClient,
  refusePlatformAction,
  requirePlatformPermission,
  requireSensitiveActionAuth,
  stepUpResponseForRefusal,
} from "@/lib/api-auth";
import { refuseActionBurst } from "@/lib/platform-impact";
import { validateCsrfOrigin } from "@/lib/csrf";
import { composeOrganizationAddress } from "@/lib/organization-profile";
import { rowToOrganization } from "@/lib/db/mappers";
import { ORGANIZATION_WITH_BILLING_COLS } from "@/lib/db/shared";
import { getServiceClient } from "@/lib/supabase-service";
import {
  isEmailNotConfigured,
  sendPendingInvitationEmail,
} from "@/features/organization/server/invitation-delivery";
import { cacheDel, CacheKey } from "@/lib/cache";
import { RESERVED_SUBDOMAINS } from "@/lib/subdomain";
import { cancelSubscription } from "@/lib/stripe";
import logger from "@/lib/logger";
import { writeGridmasterAuditLog } from "@/app/api/gridmaster/_lib/audit";
import { resetOversightFactsMemo } from "@/app/api/gridmaster/_lib/oversight";
import { apiErrorResponse } from "@/lib/error-handling";
import { formatClientErrorMessage } from "@/lib/client-facing";

export const dynamic = "force-dynamic";

const MAX_ORGANIZATION_SLUG_LENGTH = 48;
const MAX_ORGANIZATION_SLUG_ATTEMPTS = 100;

function organizationSlugBase(name: string): string {
  const normalized = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_ORGANIZATION_SLUG_LENGTH);

  return normalized || "organization";
}

function organizationSlugCandidate(base: string, attempt: number): string {
  if (attempt === 1) return base;

  const suffix = `-${attempt}`;
  return `${base.slice(0, MAX_ORGANIZATION_SLUG_LENGTH - suffix.length)}${suffix}`;
}

const createSetupSchema = z.object({
  name: z.string().trim().min(1),
  addressLine1: z.string().trim(),
  addressLine2: z.string().trim(),
  addressCity: z.string().trim(),
  addressState: z.string().trim(),
  addressPostalCode: z.string().trim(),
  addressCountry: z.string().trim(),
  phone: z.string().trim(),
  timezone: z.string().trim(),
  focusAreaLabel: z.string().trim(),
  certificationLabel: z.string().trim(),
  roleLabel: z.string().trim(),
  shiftDisplayMode: z.enum(["code", "name"]),
  superAdminFirstName: z.string().trim().optional(),
  superAdminLastName: z.string().trim().optional(),
  superAdminEmail: z.string().trim().email().optional(),
  superAdminPhone: z.string().trim().optional(),
});

const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("archiveOrganization"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("restoreOrganization"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("suspendOrganization"),
    orgId: z.guid(),
    reason: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("unsuspendOrganization"),
    orgId: z.guid(),
  }),
  z.object({
    action: z.literal("assignOrgRoleByEmail"),
    orgId: z.guid(),
    email: z.string().trim().email(),
    role: z.enum(["super_admin", "admin", "user"]),
  }),
  z.object({
    action: z.literal("createOrganizationSetup"),
    input: createSetupSchema,
  }),
]);

const ACTION_PERMISSIONS = {
  archiveOrganization: "organizations.archive",
  restoreOrganization: "organizations.manage",
  suspendOrganization: "organizations.manage",
  unsuspendOrganization: "organizations.manage",
  assignOrgRoleByEmail: "people.access.manage",
  createOrganizationSetup: "organizations.manage",
} as const satisfies Record<z.infer<typeof requestSchema>["action"], PlatformPermission>;

/** Needs fresh proof and counts against the hourly limit: each can shut an organization out or hand it over. */
const HIGH_IMPACT_ACTIONS: ReadonlySet<string> = new Set([
  "archiveOrganization",
  "suspendOrganization",
  "assignOrgRoleByEmail",
]);

// The organization cache and the login page's slug lookup (including its
// suspended/archived state, kept for up to a day) would otherwise let members
// keep passing the gate after a suspension and the sign-in page keep treating
// a closed organization as open (F-95, F-87).
async function invalidateOrganizationAccess(orgId: string, slug?: string | null): Promise<void> {
  const keys = [CacheKey.organization(orgId)];
  if (slug) keys.push(CacheKey.orgBySlug(slug));
  await cacheDel(...keys);
  // The oversight views share one facts load for a few seconds (F-89); a
  // lifecycle change must not be read back stale from it (F-107).
  resetOversightFactsMemo();
}

// A Stripe failure must not block the archive: the row is already archived,
// so log it and report the failure for the audit row and the person archiving.
async function cancelOrganizationBilling(
  serviceClient: ReturnType<typeof getServiceClient>,
  orgId: string,
): Promise<{ stripeCanceled: boolean; billingCancelFailed?: true }> {
  try {
    const { data: sub, error } = await serviceClient
      .from("subscriptions")
      .select("stripe_subscription_id")
      .eq("org_id", orgId)
      .maybeSingle();
    if (error) throw error;
    if (!sub?.stripe_subscription_id) return { stripeCanceled: false };
    await cancelSubscription(sub.stripe_subscription_id);
    await serviceClient.from("subscriptions").update({ status: "canceled" }).eq("org_id", orgId);
    await serviceClient
      .from("organizations")
      .update({ subscription_status: "canceled", payment_grace_started_at: null })
      .eq("id", orgId);
    return { stripeCanceled: true };
  } catch (stripeError) {
    logger.error(
      { err: stripeError, orgId, path: "/api/gridmaster/organizations/manage" },
      "Failed to cancel Stripe subscription on archive",
    );
    return { stripeCanceled: false, billingCancelFailed: true };
  }
}

export async function POST(req: NextRequest) {
  const csrfError = validateCsrfOrigin(req);
  if (csrfError) {
    return csrfError;
  }

  const auth = await requirePlatformPermission(req, [
    "organizations.manage",
    "organizations.archive",
    "people.access.manage",
  ]);
  if ("response" in auth) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const refusal = refusePlatformAction(auth, ACTION_PERMISSIONS[parsed.data.action]);
  if (refusal) return refusal;

  // Fresh proof, as Gridmaster account changes need (41d3, F-16): a session left
  // open must not shut an organization out or hand it over. Setup grants Super
  // Admin when it names one (41d4, F-55), and asks before it creates anything.
  if (
    HIGH_IMPACT_ACTIONS.has(parsed.data.action) ||
    (parsed.data.action === "createOrganizationSetup" && parsed.data.input.superAdminEmail)
  ) {
    const assurance = await requireSensitiveActionAuth(req);
    if ("response" in assurance) {
      return assurance.response;
    }
  }

  if (HIGH_IMPACT_ACTIONS.has(parsed.data.action)) {
    const burst = await refuseActionBurst(req, auth.user);
    if (burst) return burst;
  }

  const rpcClient = platformRpcClient(req, auth);
  const serviceClient = getServiceClient();

  // Defense in depth: the gridmaster dashboard's organization list already
  // excludes sandbox orgs (workspace_kind = 'real' filter), so this should
  // be unreachable via the UI — but guard the API directly in case a
  // sandbox org id ever reaches this route. Sandbox lifecycle is owned by
  // the user + the cron cleanup job, not gridmaster tooling.
  if (parsed.data.action !== "createOrganizationSetup") {
    const { data: targetOrg, error: targetOrgError } = await serviceClient
      .from("organizations")
      .select("workspace_kind")
      .eq("id", parsed.data.orgId)
      .maybeSingle();
    if (targetOrgError) {
      return apiErrorResponse(targetOrgError, "Couldn't update that organization. Try again.");
    }
    if (targetOrg?.workspace_kind === "sandbox") {
      return NextResponse.json(
        { error: "Practice Mode organizations aren't managed here." },
        { status: 400 },
      );
    }
  }

  try {
    switch (parsed.data.action) {
      case "archiveOrganization": {
        const { data: archived, error } = await serviceClient
          .from("organizations")
          .update({ archived_at: new Date().toISOString() })
          .eq("id", parsed.data.orgId)
          .select("id, slug")
          .maybeSingle();
        if (error) {
          throw error;
        }
        // Billing ends server-side, as the super admin's delete route does
        // (F-91). It used to be a fire-and-forget call from the browser that
        // the API never made on its own.
        const billing = await cancelOrganizationBilling(serviceClient, parsed.data.orgId);
        await invalidateOrganizationAccess(parsed.data.orgId, archived?.slug);
        await writeGridmasterAuditLog({
          serviceClient,
          actor: auth.user,
          action: "org.archived",
          resourceType: "organization",
          resourceId: parsed.data.orgId,
          orgId: parsed.data.orgId,
          details: billing,
          request: req,
        });
        return NextResponse.json({ success: true, ...billing });
      }

      case "restoreOrganization": {
        const { data: restored, error } = await serviceClient
          .from("organizations")
          .update({ archived_at: null })
          .eq("id", parsed.data.orgId)
          .select("id, slug")
          .maybeSingle();
        if (error) {
          throw error;
        }
        await invalidateOrganizationAccess(parsed.data.orgId, restored?.slug);
        await writeGridmasterAuditLog({
          serviceClient,
          actor: auth.user,
          action: "org.restored",
          resourceType: "organization",
          resourceId: parsed.data.orgId,
          orgId: parsed.data.orgId,
          request: req,
        });
        return NextResponse.json({ success: true });
      }

      case "suspendOrganization": {
        const { data: suspended, error } = await serviceClient
          .from("organizations")
          .update({
            suspended_at: new Date().toISOString(),
            suspended_reason: parsed.data.reason,
          })
          .eq("id", parsed.data.orgId)
          .select("id, slug")
          .maybeSingle();
        if (error) {
          throw error;
        }
        await invalidateOrganizationAccess(parsed.data.orgId, suspended?.slug);
        await writeGridmasterAuditLog({
          serviceClient,
          actor: auth.user,
          action: "org.suspended",
          resourceType: "organization",
          resourceId: parsed.data.orgId,
          orgId: parsed.data.orgId,
          details: { reason: parsed.data.reason },
          request: req,
        });
        return NextResponse.json({ success: true });
      }

      case "unsuspendOrganization": {
        const { data: unsuspended, error } = await serviceClient
          .from("organizations")
          .update({
            suspended_at: null,
            suspended_reason: null,
          })
          .eq("id", parsed.data.orgId)
          .select("id, slug")
          .maybeSingle();
        if (error) {
          throw error;
        }
        await invalidateOrganizationAccess(parsed.data.orgId, unsuspended?.slug);
        await writeGridmasterAuditLog({
          serviceClient,
          actor: auth.user,
          action: "org.unsuspended",
          resourceType: "organization",
          resourceId: parsed.data.orgId,
          orgId: parsed.data.orgId,
          request: req,
        });
        return NextResponse.json({ success: true });
      }

      case "assignOrgRoleByEmail": {
        const { error } = await rpcClient.rpc("assign_org_role_by_email", {
          p_email: parsed.data.email,
          p_org_id: parsed.data.orgId,
          p_org_role: parsed.data.role,
        });
        if (error) {
          const stepUp = await stepUpResponseForRefusal(req, error);
          if (stepUp) return stepUp;
          // The portal invites the address instead when no account uses it.
          if (/user with email .* not found/i.test(String(error.message ?? ""))) {
            return NextResponse.json(
              { error: "No account uses that email.", code: "ACCOUNT_NOT_FOUND" },
              { status: 404 },
            );
          }
          throw error;
        }
        await writeGridmasterAuditLog({
          serviceClient,
          actor: auth.user,
          action: "role.assigned",
          resourceType: "organization_membership",
          resourceId: parsed.data.orgId,
          orgId: parsed.data.orgId,
          details: {
            target_email: parsed.data.email,
            role: parsed.data.role,
          },
          request: req,
        });
        return NextResponse.json({ success: true });
      }

      case "createOrganizationSetup": {
        const input = parsed.data.input;
        const address = composeOrganizationAddress({
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2,
          addressCity: input.addressCity,
          addressState: input.addressState,
          addressPostalCode: input.addressPostalCode,
          addressCountry: input.addressCountry,
        });

        const slugBase = organizationSlugBase(input.name);
        let row: DbOrganization | null = null;

        for (let attempt = 1; attempt <= MAX_ORGANIZATION_SLUG_ATTEMPTS; attempt += 1) {
          const slug = organizationSlugCandidate(slugBase, attempt);
          // Sign-in refuses a reserved subdomain, so an organization named
          // "Support" becomes support-2.
          if (RESERVED_SUBDOMAINS.has(slug)) continue;
          const { data, error } = await serviceClient
            .from("organizations")
            .insert({
              name: input.name,
              // This names the wildcard subdomain, e.g. calmhaven.dubgrid.com.
              // Vercel serves it through the project's wildcard domain; no
              // per-organization domain registration is needed.
              slug,
              address,
              address_line_1: input.addressLine1,
              address_line_2: input.addressLine2,
              address_city: input.addressCity,
              address_state: input.addressState,
              address_postal_code: input.addressPostalCode,
              address_country: input.addressCountry,
              phone: input.phone,
              employee_count: null,
              focus_area_label: storedOrganizationLabel("focusArea", input.focusAreaLabel),
              certification_label: storedOrganizationLabel(
                "certification",
                input.certificationLabel,
              ),
              role_label: storedOrganizationLabel("role", input.roleLabel),
              department_label: null,
              shift_display_mode: input.shiftDisplayMode,
              // The column is NOT NULL and defaults to 'UTC'. A gridmaster may
              // leave the time zone to the super admin's own onboarding, so an
              // empty value omits the column rather than sending NULL.
              ...(input.timezone ? { timezone: input.timezone } : {}),
              pay_period_start_date: null,
              subscription_status: "trialing",
              // trial_ends_at intentionally left NULL: the trial is "pending" until
              // the first super_admin logs in (the start_trial_for_org RPC, called
              // from the login flow, then starts the 14-day clock). See
              // packages/domain/src/billing.ts trial_pending.
              enforce_conflict_prevention: false,
              data_retention_days: 365,
              feature_overrides: {},
            })
            .select(ORGANIZATION_WITH_BILLING_COLS)
            .single();

          if (!error && data) {
            row = data as DbOrganization;
            break;
          }

          // `organizations.slug` is uniquely constrained. A concurrent
          // creation with the same name retries using -2, -3, and so on.
          if (error?.code !== "23505") {
            throw error;
          }
        }

        if (!row) {
          throw new Error("Unable to generate a unique organization subdomain.");
        }

        const org = rowToOrganization(row);

        const email = input.superAdminEmail?.trim() ?? "";
        const firstName = input.superAdminFirstName?.trim() ?? "";
        const lastName = input.superAdminLastName?.trim() ?? "";
        const phone = input.superAdminPhone?.trim() ?? "";

        let superAdmin: Record<string, unknown> = { kind: "none" };

        if (email && firstName && lastName) {
          let employeeId: string | undefined;

          try {
            const { data: employeeRow, error: employeeError } = await serviceClient
              .from("employees")
              .insert({
                org_id: org.id,
                first_name: firstName,
                last_name: lastName,
                email,
                phone,
                seniority: 0,
                certification_id: null,
                role_ids: [],
                focus_area_ids: [],
                contact_notes: "",
                status: "active",
                status_changed_at: null,
                status_note: "",
                user_id: null,
                department_ids: [],
                dept_admin_ids: [],
                version: 0,
              })
              .select("id")
              .single();
            if (employeeError) {
              throw employeeError;
            }
            employeeId = employeeRow.id as string;
          } catch {
            employeeId = undefined;
          }

          const displayName = `${firstName} ${lastName}`.trim();
          const assignResult = await rpcClient.rpc("assign_org_role_by_email", {
            p_email: email,
            p_org_id: org.id,
            p_org_role: "super_admin",
          });

          if (!assignResult.error) {
            superAdmin = {
              kind: "assigned",
              displayName,
            };
          } else {
            // As the service role, which alone may call it since 050 (F-71);
            // the function still checks that the stated inviter holds the tier.
            const inviteResult = await serviceClient.rpc("send_invitation", {
              p_email: email,
              p_role: "super_admin",
              p_org_id: org.id,
              p_employee_id: employeeId ?? null,
              p_first_name: firstName,
              p_last_name: lastName,
              p_phone: phone || null,
              p_department_ids: [],
              p_dept_admin_ids: [],
              p_invited_by: auth.user.id,
            });

            if (!inviteResult.error) {
              // Sent here, not on a later click: an invitation whose email
              // never went out is removed rather than left live (F-10).
              const invitationId = inviteResult.data.invitation_id as string;
              const token = inviteResult.data.token as string;
              try {
                await sendPendingInvitationEmail({
                  orgId: org.id,
                  invitationId,
                  token,
                  email,
                  expiresAt: inviteResult.data.expires_at as string,
                  kind: "new",
                });
                superAdmin = { kind: "invited", displayName };
              } catch (sendError) {
                await serviceClient
                  .from("invitations")
                  .delete()
                  .eq("org_id", org.id)
                  .eq("id", invitationId)
                  .eq("token", token)
                  .is("accepted_at", null);
                superAdmin = {
                  kind: "invite-error",
                  displayName,
                  message: isEmailNotConfigured(sendError)
                    ? `${displayName}'s invitation wasn't sent because email is off. Invite them from People once it's back.`
                    : `Couldn't send ${displayName}'s invitation email. Invite them again from People.`,
                };
              }
            } else {
              superAdmin = {
                kind: "invite-error",
                displayName,
                message: formatClientErrorMessage(
                  inviteResult.error,
                  "Couldn't send that invitation.",
                ),
              };
            }
          }
        }

        await writeGridmasterAuditLog({
          serviceClient,
          actor: auth.user,
          action: "org.created",
          resourceType: "organization",
          resourceId: org.id,
          orgId: org.id,
          details: {
            name: org.name,
            super_admin: {
              kind: superAdmin.kind,
              displayName: superAdmin.displayName ?? null,
              email: email || null,
            },
          },
          request: req,
        });

        return NextResponse.json({
          success: true,
          org,
          superAdmin,
        });
      }
    }
  } catch (error) {
    // The database refuses to let a terminated account back into an
    // organization; that is a conflict with the account's state, not a fault.
    const message =
      error instanceof Error
        ? error.message
        : String((error as { message?: unknown })?.message ?? "");
    if (message.includes("TEAM_ACCOUNT_IN_ORGANIZATION")) {
      return NextResponse.json(
        { error: "That account is on the DubGrid team, so it can't join an organization." },
        { status: 409 },
      );
    }
    if (message.includes("ACCOUNT_TERMINATED")) {
      return apiErrorResponse(error, "Couldn't update that organization. Try again.", 409);
    }
    return apiErrorResponse(error, "Couldn't update that organization. Try again.");
  }
}
