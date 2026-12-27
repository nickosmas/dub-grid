import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { describeAction, formatDetails, getAuditActorLabel } from "@/lib/activity-log-utils";
import type { EnrichedAuditEntry } from "./enrich";
import { isSystemActivity } from "./grouping";
import { forOrganizationReader, forOrganizationReaders } from "./support-access";

const MEMBER_ID = "8f3ccbf3-67a4-48e5-885b-34f65282726f";
const REASON = "Payroll dispute raised by the owner";

function entry(overrides: Partial<EnrichedAuditEntry> = {}): EnrichedAuditEntry {
  return {
    id: 1,
    orgId: "org-1",
    orgName: "Calm Haven",
    actorId: "team-member-id",
    actorEmail: "support.person@example.com",
    actorName: "Sam Support",
    actorAvatarColor: 3,
    action: "impersonation.view_started",
    resourceType: "organization_view_session",
    resourceId: "session-1",
    targetLabel: null,
    targetEmail: null,
    targetUserId: null,
    details: { initiated_by: "gridmaster", role: "admin", reason: REASON },
    createdAt: "2026-12-27T08:00:00.000Z",
    ...overrides,
  } as EnrichedAuditEntry;
}

describe("a visit as the organization reads it", () => {
  it.each([
    ["admin", "Viewed your organization as an Admin"],
    ["super_admin", "Viewed your organization as a Super Admin"],
    ["user", "Viewed your organization as a User"],
  ])("names the access role %s", (role, headline) => {
    const shown = forOrganizationReader(
      entry({ details: { initiated_by: "gridmaster", role, reason: REASON } }),
    );
    expect(describeAction(shown)).toBe(headline);
    expect(formatDetails(shown)).toEqual([{ label: "Access", value: "View only" }]);
  });

  it("names the member whose view or account was used", () => {
    const followed = { targetLabel: "Carol Henderson" };
    const viewed = forOrganizationReader(
      entry({
        ...followed,
        details: {
          initiated_by: "gridmaster",
          role: "user",
          reason: REASON,
          targetUserId: MEMBER_ID,
        },
      }),
    );
    const used = forOrganizationReader(
      entry({
        ...followed,
        action: "impersonation.started",
        resourceType: "impersonation_session",
        details: { initiated_by: "gridmaster", justification: REASON, targetUserId: MEMBER_ID },
      }),
    );
    expect(describeAction(viewed)).toBe("Viewed your organization as Carol Henderson");
    expect(describeAction(used)).toBe("Used Carol Henderson's account");
    expect(formatDetails(used)).toEqual([{ label: "Access", value: "Can make changes" }]);
  });

  it("names the member in Gridmaster's own log too", () => {
    const details = {
      initiated_by: "gridmaster",
      role: "user",
      reason: REASON,
      targetUserId: MEMBER_ID,
    };
    expect(describeAction(entry({ targetLabel: "Carol Henderson", details }))).toBe(
      "Started a view-only session in Calm Haven as Carol Henderson",
    );
  });

  it("knows a change made inside a member's account once it no longer names anyone", () => {
    const shown = forOrganizationReader(
      entry({ action: "role.changed", actorId: null, details: { from: "a" }, byDubGrid: true }),
    );
    expect(shown).toMatchObject({ actorName: "DubGrid Support", details: { from: "a" } });
    expect(isSystemActivity(shown)).toBe(false);
  });

  it("carries no reason, session or team member", () => {
    const sent = JSON.stringify(forOrganizationReader(entry()));
    for (const secret of [REASON, "session-1", "team-member-id", "support.person", "Sam Support"]) {
      expect(sent).not.toContain(secret);
    }
  });

  it("says an organization was suspended without the reason typed for the team", () => {
    const details = { initiated_by: "gridmaster", reason: REASON };
    const shown = forOrganizationReader(
      entry({ action: "org.suspended", resourceType: "organization", details }),
    );
    expect(describeAction(shown)).toBe("Suspended the organization");
    expect(JSON.stringify(shown)).not.toContain(REASON);
  });

  it("reads as DubGrid Support's, not as an automatic update", () => {
    const shown = forOrganizationReader(entry());
    expect(getAuditActorLabel(shown)).toBe("DubGrid Support");
    expect(isSystemActivity(shown)).toBe(false);
  });

  it("keeps DubGrid's other changes and drops only who made them", () => {
    const details = { initiated_by: "gridmaster", from: "a", to: "b" };
    const shown = forOrganizationReader(entry({ action: "role.changed", details }));
    expect(shown).toMatchObject({ action: "role.changed", details, actorEmail: null });
    expect(shown.actorName).toBe("DubGrid Support");
  });

  it.each([
    ["billing.grace_extended", "DubGrid Billing"],
    ["org.updated", "DubGrid Operations"],
    ["user.force_logout", "DubGrid Security"],
    ["user.mfa_reset", "DubGrid Support"],
    ["impersonation.started", "DubGrid Support"],
  ])("names the team behind %s, never the person or their role", (action, team) => {
    const details = { initiated_by: "gridmaster", viewer_role: "owner" };
    const shown = forOrganizationReader(entry({ action, details }));
    expect(getAuditActorLabel(shown)).toBe(team);
    expect(shown.actorId).toBe("dubgrid");
  });

  it("finds the team by account when a change was made inside a member's account", async () => {
    const rows: Record<string, unknown[]> = {
      profiles: [
        { id: "owner-id", platform_role: "gridmaster" },
        { id: "member-id", platform_role: "none" },
        { id: "former-owner-id", platform_role: "none" },
      ],
      platform_role_assignments: [{ user_id: "support-id" }],
      impersonation_sessions: [{ gridmaster_id: "former-owner-id" }],
    };
    const client = {
      from: (table: string) => ({
        select: () => ({ in: async () => ({ data: rows[table], error: null }) }),
      }),
    } as unknown as SupabaseClient;
    const by = (actorId: string) => entry({ actorId, action: "shift.created", details: {} });
    const shown = await forOrganizationReaders(
      client,
      [by("owner-id"), by("support-id"), by("former-owner-id"), by("member-id")],
      "viewer-id",
    );
    expect(shown.map((row) => [row.actorId, row.actorName, row.actorEmail])).toEqual([
      ["dubgrid", "DubGrid Support", null],
      ["dubgrid", "DubGrid Support", null],
      ["dubgrid", "DubGrid Support", null],
      ["member-id", "Sam Support", "support.person@example.com"],
    ]);
  });

  it("leaves the organization's own changes alone", () => {
    const own = entry({ action: "employee.updated", details: { field: "name" } });
    expect(forOrganizationReader(own)).toBe(own);
  });
});
