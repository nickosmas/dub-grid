import { beforeEach, describe, expect, it } from "vitest";
import {
  OVERSIGHT_PAGE_SIZE,
  loadGridmasterOrgBilling,
  buildPlatformActivitySummary,
  loadGridmasterCompliance,
  loadGridmasterOrgHealth,
  loadGridmasterOverview,
  loadGridmasterSecurity,
  resetOversightFactsMemoForTests,
} from "./oversight";

const orgId = "11111111-1111-4111-8111-111111111111";
const now = new Date("2026-05-03T12:00:00.000Z");

function auditRow(action: string, offsetMinutes: number, details: Record<string, unknown> = {}) {
  return {
    id: offsetMinutes,
    org_id: orgId,
    action,
    details,
    created_at: new Date(now.getTime() - offsetMinutes * 60_000).toISOString(),
  };
}

describe("gridmaster platform activity summary", () => {
  it("classifies high-volume normal operations without raising a review signal", () => {
    const auditRows = Array.from({ length: 24 }, (_, index) =>
      auditRow(index % 2 === 0 ? "employee.benched" : "employee.activated", index + 1),
    );
    auditRows.push(auditRow("employee.created", 30, { bulkImport: true, total: 125 }));

    const summary = buildPlatformActivitySummary({
      auditRows,
      organizations: [{ id: orgId, name: "Arden Wood" }],
      now,
    });

    expect(summary.last24hCount).toBe(25);
    expect(summary.reviewRecommendedOrganizations).toEqual([]);
    expect(summary.busiestOrganizations[0]).toMatchObject({
      orgId,
      orgName: "Arden Wood",
      actionCount: 25,
      operationalActionCount: 25,
      highRiskActionCount: 0,
      classification: "normal_operation",
      reason: "Normal operational activity",
    });
  });

  it("reserves review signals for explicit high-risk audited actions", () => {
    const summary = buildPlatformActivitySummary({
      auditRows: [
        auditRow("employee.updated", 1),
        auditRow("org.suspended", 2),
        // A platform kill-switch change is a platform-wide risk (F-97).
        auditRow("platform_feature_flags.updated", 3),
      ],
      organizations: [{ id: orgId, name: "Arden Wood" }],
      now,
    });

    expect(summary.reviewRecommendedOrganizations).toHaveLength(1);
    expect(summary.reviewRecommendedOrganizations[0]).toMatchObject({
      orgId,
      classification: "review_recommended",
      highRiskActionCount: 2,
      reason: "2 review-worthy audited actions",
    });
  });
});

const orderedBy: string[] = [];
const filteredBy: string[] = [];

class MockQuery {
  constructor(private readonly rows: Record<string, unknown>[]) {}

  select() {
    return this;
  }

  eq(_column?: string, _value?: string) {
    return this;
  }

  gte() {
    return this;
  }

  in(column: string, values: unknown[]) {
    filteredBy.push(`${column} in ${values.join(",")}`);
    return new MockQuery(this.rows.filter((row) => values.includes(row[column])));
  }

  is(column: string, value: null) {
    filteredBy.push(`${column} is ${value}`);
    return new MockQuery(this.rows.filter((row) => (row[column] ?? null) === value));
  }

  not(column: string, _operator: string, value: null) {
    return new MockQuery(this.rows.filter((row) => (row[column] ?? null) !== value));
  }

  order(column?: string) {
    if (column) orderedBy.push(column);
    return this;
  }

  limit(count: number) {
    return new MockQuery(this.rows.slice(0, count));
  }

  range(from: number, to: number) {
    return new MockQuery(this.rows.slice(from, to + 1));
  }

  then<
    TResult1 = { data: Record<string, unknown>[]; count: number; error: null },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((value: {
          data: Record<string, unknown>[];
          count: number;
          error: null;
        }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({
      data: this.rows,
      count: this.rows.length,
      error: null,
    }).then(onfulfilled, onrejected);
  }
}

function mockServiceClient(tables: Record<string, Record<string, unknown>[]>) {
  const reads: string[] = [];
  return {
    reads,
    from(table: string) {
      reads.push(table);
      return new MockQuery(tables[table] ?? []);
    },
  };
}

beforeEach(() => {
  resetOversightFactsMemoForTests();
});

function organizationRow() {
  return {
    id: orgId,
    name: "Arden Wood",
    slug: "arden-wood",
    address: "",
    address_line_1: "",
    address_line_2: "",
    address_city: "",
    address_state: "",
    address_postal_code: "",
    address_country: "",
    phone: "",
    employee_count: 0,
    focus_area_label: "Focus Areas",
    certification_label: "Certifications",
    role_label: "Roles",
    department_label: "Scheduled Departments",
    shift_display_mode: "code",
    timezone: "America/Los_Angeles",
    pay_period_start_date: null,
    archived_at: null,
    suspended_at: null,
    suspended_reason: null,
    enforce_conflict_prevention: false,
    coverage_rule_config: null,
    stripe_customer_id: null,
    subscription_status: "trialing",
    trial_ends_at: null,
    subscription_seats: null,
    data_retention_days: 365,
    feature_overrides: {},
    updated_at: now.toISOString(),
  };
}

describe("gridmaster organization health facts", () => {
  it("asks only for real organizations, never Test Sandbox clones", async () => {
    const filters: Array<[string, string]> = [];
    const client = {
      from(table: string) {
        const query = new MockQuery(table === "organizations" ? [organizationRow()] : []);
        if (table === "organizations") {
          query.eq = (column: string, value: string) => {
            filters.push([column, value]);
            return query;
          };
        }
        return query;
      },
    };

    await loadGridmasterOrgHealth(client);

    // Once for the organizations and once for whether each has published.
    expect(filters).toEqual([
      ["workspace_kind", "real"],
      ["workspace_kind", "real"],
    ]);
  });

  it("excludes archived memberships from user and active-session counts", async () => {
    const activeUserId = "22222222-2222-4222-8222-222222222222";
    const archivedUserId = "33333333-3333-4333-8333-333333333333";
    const recentSessionAt = new Date().toISOString();

    const summaries = await loadGridmasterOrgHealth(
      mockServiceClient({
        organizations: [organizationRow()],
        organization_memberships: [
          {
            org_id: orgId,
            user_id: activeUserId,
            org_role: "user",
            joined_at: now.toISOString(),
            updated_at: now.toISOString(),
            archived_at: null,
          },
          {
            org_id: orgId,
            user_id: archivedUserId,
            org_role: "user",
            joined_at: now.toISOString(),
            updated_at: now.toISOString(),
            archived_at: now.toISOString(),
          },
        ],
        user_sessions: [
          {
            user_id: activeUserId,
            refresh_token_hash: "hash",
            platform: "web",
            app_version: null,
            device_label: null,
            last_active_at: recentSessionAt,
            created_at: recentSessionAt,
          },
          {
            user_id: archivedUserId,
            refresh_token_hash: "hash",
            platform: "web",
            app_version: null,
            device_label: null,
            last_active_at: recentSessionAt,
            created_at: recentSessionAt,
          },
        ],
      }),
      orgId,
    );

    expect(summaries).toHaveLength(1);
    expect(summaries[0].supportSnapshot.userCount).toBe(1);
    expect(summaries[0].supportSnapshot.activeUsers30d).toBe(1);
    expect(summaries[0].supportSnapshot.activeSessions).toBe(1);
  });

  it("flags a trial that has ended as a billing risk", async () => {
    const daysFromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    const flagsFor = async (trialEndsAt: string) => {
      resetOversightFactsMemoForTests();
      const [summary] = await loadGridmasterOrgHealth(
        mockServiceClient({
          organizations: [{ ...organizationRow(), trial_ends_at: trialEndsAt }],
        }),
        orgId,
      );
      return summary.riskFlags;
    };

    expect(await flagsFor(daysFromNow(5))).not.toContain("billing_risk");
    expect(await flagsFor(daysFromNow(-1))).toContain("billing_risk");
    expect(await flagsFor(daysFromNow(-10))).toContain("billing_risk");
  });

  it("doesn't flag a paused trial that has run out", async () => {
    resetOversightFactsMemoForTests();
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const [summary] = await loadGridmasterOrgHealth(
      mockServiceClient({
        organizations: [
          {
            ...organizationRow(),
            trial_ends_at: tenDaysAgo,
            billing_paused_at: tenDaysAgo,
            billing_paused_reason: "Contract renewal",
          },
        ],
      }),
      orgId,
    );

    expect(summary.riskFlags).not.toContain("billing_risk");
  });

  it("pages past PostgREST's row cap so a large tenant is counted in full", async () => {
    const total = OVERSIGHT_PAGE_SIZE * 2 + 7;
    const memberships = Array.from({ length: total }, (_, index) => ({
      org_id: orgId,
      user_id: `user-${index}`,
      org_role: "user",
      joined_at: now.toISOString(),
      updated_at: now.toISOString(),
      archived_at: null,
    }));
    const client = mockServiceClient({
      organizations: [organizationRow()],
      organization_memberships: memberships,
    });

    const summaries = await loadGridmasterOrgHealth(client);

    expect(summaries[0].supportSnapshot.userCount).toBe(total);
    expect(client.reads.filter((table) => table === "organization_memberships")).toHaveLength(3);
  });

  it("orders every page by id and pages the 30-day cell count past the cap (F-178)", async () => {
    orderedBy.length = 0;
    const total = OVERSIGHT_PAGE_SIZE + 3;
    const cells = Array.from({ length: total }, () => ({
      org_id: orgId,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    }));
    const client = mockServiceClient({
      organizations: [organizationRow()],
      schedule_cells: cells,
    });

    const summaries = await loadGridmasterOrgHealth(client);

    expect(summaries[0].supportSnapshot.scheduleCellsCreated30d).toBe(total);
    expect(client.reads.filter((table) => table === "schedule_cells")).toHaveLength(2);
    expect(orderedBy.filter((column) => column === "id").length).toBeGreaterThan(10);
  });

  it("reads only waiting requests and invitations, not their whole history (F-178)", async () => {
    filteredBy.length = 0;
    const later = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const request = (status: string) => ({
      org_id: orgId,
      type: "pickup",
      status,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
      resolved_at: null,
      expires_at: later,
    });
    const invitation = (accepted: boolean) => ({
      org_id: orgId,
      email: "pat@example.com",
      accepted_at: accepted ? now.toISOString() : null,
      revoked_at: null,
      expires_at: later,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    });
    const client = mockServiceClient({
      organizations: [organizationRow()],
      shift_requests: [
        request("open"),
        request("pending_approval"),
        request("approved"),
        request("expired"),
      ],
      invitations: [invitation(false), invitation(true)],
    });

    const [summary] = await loadGridmasterOrgHealth(client);

    expect(summary.supportSnapshot.openShiftRequests).toBe(2);
    expect(summary.supportSnapshot.pendingInvitations).toBe(1);
    expect(filteredBy).toEqual(
      expect.arrayContaining([
        "status in open,pending_approval",
        "accepted_at is null",
        "revoked_at is null",
      ]),
    );
  });

  it("reads every audit row in the 30-day window, not the newest 1,000 (F-265)", async () => {
    const realNow = Date.now();
    const auditAt = (minutesAgo: number) => new Date(realNow - minutesAgo * 60_000).toISOString();
    const busy = Array.from({ length: 1_200 }, (_, index) => ({
      id: `b-${String(index).padStart(4, "0")}`,
      org_id: orgId,
      action: "employee.updated",
      details: {},
      created_at: auditAt(60 + index),
    }));
    const publishedAt = auditAt(3 * 24 * 60);
    const client = mockServiceClient({
      organizations: [organizationRow()],
      audit_log_full: [
        {
          id: "a-publish",
          org_id: orgId,
          action: "schedule.published",
          details: {},
          created_at: publishedAt,
        },
        ...busy,
        {
          id: "c-gdpr",
          org_id: orgId,
          action: "gdpr.export",
          details: {},
          created_at: auditAt(5 * 24 * 60),
        },
      ],
    });

    const [overview, compliance] = await Promise.all([
      loadGridmasterOverview(client),
      loadGridmasterCompliance(client),
    ]);
    const health = await loadGridmasterOrgHealth(client);

    expect(overview.activitySummary.last7dCount).toBe(1_202);
    expect(health[0].supportSnapshot.lastSchedulePublishAt).toBe(publishedAt);
    expect(compliance.gdprEvents).toHaveLength(1);
    expect(client.reads.filter((table) => table === "audit_log_full").length).toBeGreaterThan(2);
  });

  it("drops the shared facts load when a lifecycle change asks it to", async () => {
    const { resetOversightFactsMemo } = await import("./oversight");
    const client = mockServiceClient({ organizations: [organizationRow()] });

    await loadGridmasterOrgHealth(client);
    const readsAfterFirst = client.reads.length;
    resetOversightFactsMemo();
    await loadGridmasterOrgHealth(client);

    expect(client.reads.length).toBe(readsAfterFirst * 2);
  });

  it("shares one facts load across the portal's burst of requests", async () => {
    const client = mockServiceClient({ organizations: [organizationRow()] });

    await loadGridmasterOrgHealth(client);
    const readsAfterFirst = client.reads.length;
    await loadGridmasterOrgHealth(client);

    expect(client.reads.length).toBe(readsAfterFirst);
  });
});

describe("loadGridmasterSecurity", () => {
  it("counts what the sessions list shows: registered, and not the current team's", async () => {
    const usedAt = new Date().toISOString();
    const session = (user_id: string, refresh_token_hash: string | null = "hash") => ({
      user_id,
      refresh_token_hash,
      platform: "web",
      last_active_at: usedAt,
    });

    const security = await loadGridmasterSecurity(
      mockServiceClient({
        platform_leads: [{ user_id: "owner" }],
        platform_role_assignments: [
          { user_id: "support", revoked_at: null },
          { user_id: "left", revoked_at: usedAt },
        ],
        user_sessions: [
          session("owner"),
          session("support"),
          session("left"),
          session("someone", null),
        ],
      }),
    );

    expect(security.sessionSummary).toMatchObject({ active24h: 1, web: 1 });
  });
});

describe("loadGridmasterOrgBilling", () => {
  function singleOrgClient(tables: Record<string, { data: unknown; error: null }>) {
    const filters: Array<[string, string, unknown]> = [];
    return {
      filters,
      from(table: string) {
        const result = tables[table] ?? { data: null, error: null };
        const query: Record<string, unknown> = {
          select: () => query,
          eq: (column: string, value: unknown) => {
            filters.push([table, column, value]);
            return query;
          },
          is: () => query,
          maybeSingle: async () => result,
          then: (resolve: (value: unknown) => unknown) => resolve(result),
        };
        return query;
      },
    };
  }

  it("builds one organization's billing row from its own records", async () => {
    const client = singleOrgClient({
      organizations: {
        data: { ...organizationRow(), stripe_customer_id: "cus_1", subscription_seats: 4 },
        error: null,
      },
      subscriptions: {
        data: { stripe_subscription_id: "sub_1", status: "active", quantity: 4 },
        error: null,
      },
      employees: {
        data: [
          { status: "active", archived_at: null, user_id: "u1" },
          { status: "active", archived_at: null, user_id: null },
          { status: "removed", archived_at: now.toISOString(), user_id: null },
        ],
        error: null,
      },
      organization_memberships: { data: [{ user_id: "u1" }, { user_id: "u2" }], error: null },
    });

    const summary = await loadGridmasterOrgBilling(client, orgId);

    expect(summary).toMatchObject({
      orgId,
      stripeCustomerId: "cus_1",
      stripeSubscriptionId: "sub_1",
      seats: 4,
      appUsers: 3,
      employeeCount: 2,
      seatDelta: 1,
    });
    expect(client.filters).toContainEqual(["organizations", "workspace_kind", "real"]);
  });

  it("counts no seat for an internal account", async () => {
    const client = singleOrgClient({
      organizations: { data: organizationRow(), error: null },
      subscriptions: { data: null, error: null },
      employees: { data: [{ status: "active", archived_at: null, user_id: "u1" }], error: null },
      organization_memberships: { data: [{ user_id: "u1" }, { user_id: "qa-1" }], error: null },
      profiles: { data: [{ id: "qa-1" }], error: null },
    });

    const summary = await loadGridmasterOrgBilling(client, orgId);

    expect(summary?.appUsers).toBe(1);
  });

  it("returns nothing for an unknown or sandbox organization", async () => {
    const client = singleOrgClient({});

    await expect(loadGridmasterOrgBilling(client, orgId)).resolves.toBeNull();
  });
});
