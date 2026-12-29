import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const readLoginLock = vi.fn();
vi.mock("@/lib/rate-limit", () => ({
  readLoginLock: (email: string) => readLoginLock(email),
}));

import { buildPersonRecordForStaff, buildPersonRecordForUser } from "./person-record";

type Row = Record<string, unknown>;

/**
 * A query builder over fixture rows that honours `select`, so a column the
 * builder does not ask for (a token, an IP) never reaches the record.
 */
function query(rows: Row[]) {
  let current = rows;
  let columns: string[] | null = null;
  const pick = (row: Row) =>
    columns
      ? Object.fromEntries(
          columns.map((column) => {
            // An embed such as `organizations!inner(workspace_kind)` reads its fixture key.
            const key = column.split(/[!(]/)[0];
            return [key, row[key]];
          }),
        )
      : row;
  const builder = {
    select(list: string) {
      columns = list.split(/,(?![^(]*\))/).map((column) => column.trim());
      return builder;
    },
    eq(column: string, value: unknown) {
      current = current.filter((row) => row[column] === value);
      return builder;
    },
    in(column: string, values: unknown[]) {
      current = current.filter((row) => values.includes(row[column]));
      return builder;
    },
    is(column: string, value: unknown) {
      current = current.filter((row) => (row[column] ?? null) === value);
      return builder;
    },
    gt(column: string, value: string) {
      current = current.filter((row) => String(row[column]) > value);
      return builder;
    },
    order() {
      return builder;
    },
    limit(count: number) {
      current = current.slice(0, count);
      return builder;
    },
    maybeSingle: async () => ({ data: current[0] ? pick(current[0]) : null, error: null }),
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
      return Promise.resolve({ data: current.map(pick), error: null }).then(resolve, reject);
    },
  };
  return builder;
}

const USER = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const GRIDMASTER = "33333333-3333-4333-8333-333333333333";
const ORG_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ORG_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const STAFF_A = "44444444-4444-4444-8444-444444444444";
const UNLINKED = "55555555-5555-4555-8555-555555555555";
const FUTURE = "2099-01-01T00:00:00.000Z";

function employee(overrides: Row): Row {
  return {
    org_id: ORG_A,
    employee_number: 7,
    first_name: "Ada",
    last_name: "Lovelace",
    employment_type: "full_time",
    status: "active",
    status_changed_at: null,
    status_note: "",
    certification_id: null,
    role_ids: [],
    seniority: 1,
    focus_area_ids: [],
    phone: "555-0100",
    email: "ada@example.com",
    contact_notes: "",
    archived_at: null,
    user_id: USER,
    department_ids: [3],
    dept_admin_ids: [],
    version: 4,
    created_at: "2026-01-01T00:00:00.000Z",
    created_by: ADMIN,
    updated_by: ADMIN,
    updated_at: "2026-02-01T00:00:00.000Z",
    organizations: { workspace_kind: "real" },
    ...overrides,
  };
}

function invitation(overrides: Row): Row {
  return {
    org_id: ORG_A,
    invited_by: ADMIN,
    email: "ada@example.com",
    role_to_assign: "user",
    token: "secret-invitation-token",
    expires_at: FUTURE,
    accepted_at: null,
    revoked_at: null,
    created_at: "2026-01-02T00:00:00.000Z",
    updated_at: null,
    employee_id: STAFF_A,
    first_name: "Ada",
    last_name: "Lovelace",
    phone: null,
    department_ids: [],
    dept_admin_ids: [],
    ...overrides,
  };
}

function fixtures(): Record<string, Row[]> {
  return {
    profiles: [
      {
        id: USER,
        first_name: "Ada",
        last_name: "Lovelace",
        mfa_enabled: true,
        mfa_reenroll_required_at: "2026-09-26T09:00:00.000Z",
        terms_version: "2026-05",
        terms_accepted_at: "2026-01-03T00:00:00.000Z",
        scheduled_deletion_at: null,
        deactivation_warned_at: null,
        deactivated_at: null,
        deactivated_by: null,
        terminated_at: null,
        terminated_by: null,
        terminated_reason: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-03T00:00:00.000Z",
      },
      { id: GRIDMASTER },
    ],
    platform_leads: [{ user_id: GRIDMASTER, role: "owner" }],
    terms_acceptances: [
      {
        user_id: USER,
        terms_version: "2026-05",
        accepted_at: "2026-01-03T00:00:00.000Z",
        ip_address: "203.0.113.9",
        user_agent: "Mobile Safari",
      },
    ],
    cookie_consents: [
      {
        user_id: USER,
        ip_hash: "abc123hash",
        consent: { essential: true, analytics: false },
        consent_version: "1",
        created_at: "2026-01-03T00:00:00.000Z",
        user_agent: "Chrome",
      },
    ],
    impersonation_sessions: [
      {
        gridmaster_id: GRIDMASTER,
        target_user_id: USER,
        target_org_id: ORG_A,
        ip_address: "198.51.100.4",
        created_at: "2026-09-26T10:00:00.000Z",
        expires_at: FUTURE,
        ended_at: null,
      },
    ],
    organization_memberships: [
      {
        id: "m-a",
        user_id: USER,
        org_id: ORG_A,
        org_role: "admin",
        admin_permissions: { canManageEmployees: true },
        joined_at: "2026-01-03T00:00:00.000Z",
        schedule_last_viewed_at: "2026-09-20T00:00:00.000Z",
        archived_at: null,
        archived_by: null,
        department_ids: [3],
        dept_admin_ids: [3],
        phone: null,
        onboarding_completed_at: "2026-01-04T00:00:00.000Z",
        tooltip_tours_completed: { schedule: true },
        updated_at: "2026-01-04T00:00:00.000Z",
      },
      {
        id: "m-b",
        user_id: USER,
        org_id: ORG_B,
        org_role: "user",
        admin_permissions: null,
        joined_at: "2025-06-01T00:00:00.000Z",
        schedule_last_viewed_at: null,
        archived_at: "2026-03-01T00:00:00.000Z",
        archived_by: ADMIN,
        department_ids: [],
        dept_admin_ids: [],
        phone: null,
        onboarding_completed_at: null,
        tooltip_tours_completed: {},
        updated_at: "2026-03-01T00:00:00.000Z",
      },
    ],
    employees: [
      employee({ id: STAFF_A }),
      employee({
        id: UNLINKED,
        org_id: ORG_B,
        user_id: null,
        first_name: "Grace",
        email: "grace@example.com",
      }),
    ],
    invitations: [
      invitation({ id: "inv-accepted", accepted_at: "2026-01-03T00:00:00.000Z" }),
      invitation({
        id: "inv-revoked",
        revoked_at: "2025-12-20T00:00:00.000Z",
        created_at: "2025-12-19T00:00:00.000Z",
      }),
      invitation({
        id: "inv-expired",
        org_id: ORG_B,
        employee_id: null,
        expires_at: "2025-06-04T00:00:00.000Z",
        created_at: "2025-06-01T00:00:00.000Z",
      }),
      invitation({
        id: "inv-grace",
        org_id: ORG_B,
        email: "grace@example.com",
        employee_id: UNLINKED,
      }),
    ],
    user_known_devices: [
      {
        id: "dev-1",
        user_id: USER,
        device_hash: "secret-device-hash",
        platform: "ios",
        first_seen_at: "2026-09-01T00:00:00.000Z",
        last_seen_at: "2026-09-20T00:00:00.000Z",
      },
    ],
    user_sessions: [
      {
        id: "ses-1",
        user_id: USER,
        org_id: ORG_A,
        platform: "web",
        device_label: "Macintosh",
        browser_name: "Chrome",
        browser_version: "151",
        app_version: null,
        ip_address: "192.0.2.77",
        refresh_token_hash: "secret-refresh-hash",
        supabase_session_id: "auth-session-1",
        location_city: "Athens",
        location_country: "GR",
        created_at: "2026-09-25T00:00:00.000Z",
        last_active_at: "2026-09-26T08:00:00.000Z",
      },
    ],
    mobile_device_tokens: [
      {
        id: "push-1",
        user_id: USER,
        org_id: ORG_A,
        platform: "ios",
        expo_push_token: "ExponentPushToken[secret]",
        last_seen_at: "2026-09-26T07:00:00.000Z",
        disabled_at: null,
        created_at: "2026-09-02T00:00:00.000Z",
      },
    ],
    calendar_feed_tokens: [
      {
        id: "feed-1",
        user_id: USER,
        org_id: ORG_A,
        token_hash: "secret-feed-hash",
        issued_at: "2026-09-03T00:00:00.000Z",
        revoked_at: null,
      },
    ],
    organizations: [
      {
        id: ORG_A,
        name: "Calm Haven",
        slug: "calmhaven",
        workspace_kind: "real",
        department_label: "Units",
        focus_area_label: "Wings",
        role_label: null,
        certification_label: null,
      },
      { id: ORG_B, name: "Birch Court", slug: "birch", workspace_kind: "real" },
    ],
    departments: [
      { id: 3, org_id: ORG_A, name: "Nursing", type: "management", archived_at: null },
      { id: 4, org_id: ORG_B, name: "Kitchen" },
    ],
    focus_areas: [
      { id: 5, org_id: ORG_A, name: "East Wing", sort_order: 2 },
      { id: 6, org_id: ORG_A, name: "Annex", sort_order: 1 },
      { id: 7, org_id: ORG_A, name: "Old Wing", sort_order: 0, archived_at: "2026-01-01" },
    ],
    absence_types: [{ id: 9, org_id: ORG_A, name: "Vacation", label: "V", sort_order: 1 }],
    organization_roles: [{ id: 8, org_id: ORG_A, name: "Charge" }],
    certifications: [{ id: 2, org_id: ORG_B, name: "RN" }],
  };
}

const AUTH_USERS: Record<string, Row> = {
  [USER]: {
    id: USER,
    email: "ada@example.com",
    created_at: "2026-01-01T00:00:00.000Z",
    last_sign_in_at: "2026-09-25T08:00:00.000Z",
    email_confirmed_at: "2026-01-01T00:00:00.000Z",
    factors: [
      {
        id: "factor-1",
        friendly_name: "Phone",
        factor_type: "totp",
        status: "verified",
        created_at: "2026-02-01T00:00:00.000Z",
        updated_at: "2026-02-01T00:00:00.000Z",
        last_challenged_at: "2026-09-25T08:00:00.000Z",
      },
    ],
  },
  [ADMIN]: { id: ADMIN, email: "admin@example.com" },
  [GRIDMASTER]: { id: GRIDMASTER, email: "gm@dubgrid.com" },
};

function fakeClient(tables = fixtures(), authError: unknown = null, emailsError: unknown = null) {
  return {
    from: (table: string) => query(tables[table] ?? []),
    rpc: vi.fn(async (_fn: string, { p_user_ids }: { p_user_ids: string[] }) => ({
      data: emailsError
        ? null
        : p_user_ids
            .filter((id) => AUTH_USERS[id])
            .map((id) => ({ id, email: AUTH_USERS[id].email })),
      error: emailsError,
    })),
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: authError ? null : (AUTH_USERS[id] ?? null) },
          error: authError ?? (AUTH_USERS[id] ? null : { message: "User not found", status: 404 }),
        }),
      },
    },
  } as unknown as SupabaseClient;
}

describe("someone whose account was deleted", () => {
  const GONE = "66666666-6666-4666-8666-666666666666";
  const kept = {
    user_id: GONE,
    email: "gia@example.com",
    first_name: "Gia",
    last_name: "Gone",
    organizations: [{ orgId: ORG_A, orgName: "Calm Haven", orgRole: "user", employeeId: STAFF_A }],
    team_roles: [],
    deleted_at: "2026-12-01T00:00:00.000Z",
    deleted_by: ADMIN,
    reason: "Left in March",
  };

  it("keeps their page, with the staff record and who deleted the account", async () => {
    const tables = { ...fixtures(), deleted_accounts: [kept] };
    const person = await buildPersonRecordForUser(fakeClient(tables), GONE, ["owner"]);

    expect(person?.account).toBeNull();
    expect(person?.deleted).toMatchObject({ firstName: "Gia", reason: "Left in March" });
    expect(person?.organizations.map(({ org }) => org.id)).toEqual([ORG_A]);
    expect(person?.organizations[0]?.employees.map(({ id }) => id)).toEqual([STAFF_A]);
    expect(person?.actors[ADMIN]).toBe("admin@example.com");
  });

  it("is linked from the account they came back with", async () => {
    const tables = {
      ...fixtures(),
      deleted_accounts: [{ ...kept, email: "ada@example.com" }],
    };
    const person = await buildPersonRecordForUser(fakeClient(tables), USER, ["owner"]);
    expect(person?.deleted).toBeNull();
    expect(person?.earlierAccounts).toEqual([{ userId: GONE, deletedAt: kept.deleted_at }]);
  });
});

describe("buildPersonRecordForUser", () => {
  beforeEach(() => {
    readLoginLock.mockResolvedValue({ locked: true, resetsAt: "2026-09-26T12:15:00.000Z" });
  });

  it("gathers the account, profile, consent and every organization", async () => {
    const person = await buildPersonRecordForUser(fakeClient(), USER, ["owner"]);

    expect(person?.account).toEqual({
      userId: USER,
      email: "ada@example.com",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSignInAt: "2026-09-25T08:00:00.000Z",
      emailConfirmedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(person?.profile).toMatchObject({ firstName: "Ada", mfaEnabled: true });
    expect(person?.termsAcceptances).toEqual([
      { version: "2026-05", acceptedAt: "2026-01-03T00:00:00.000Z", userAgent: "Mobile Safari" },
    ]);
    expect(person?.cookieConsents[0]).toMatchObject({ version: "1", userAgent: "Chrome" });
    expect(person?.liveImpersonation).toEqual({
      gridmasterId: GRIDMASTER,
      orgId: ORG_A,
      startedAt: "2026-09-26T10:00:00.000Z",
      expiresAt: FUTURE,
    });
    expect(person?.loginLock).toEqual({ locked: true, resetsAt: "2026-09-26T12:15:00.000Z" });
    expect(readLoginLock).toHaveBeenCalledWith("ada@example.com");
    expect(person?.organizations.map((organization) => organization.org.name)).toEqual([
      "Birch Court",
      "Calm Haven",
    ]);
  });

  it("keeps archived memberships and every invitation state", async () => {
    const person = await buildPersonRecordForUser(fakeClient(), USER, ["owner"]);
    const birch = person?.organizations.find((organization) => organization.org.id === ORG_B);
    const calm = person?.organizations.find((organization) => organization.org.id === ORG_A);

    expect(birch?.membership).toMatchObject({
      archivedAt: "2026-03-01T00:00:00.000Z",
      archivedBy: ADMIN,
    });
    expect(birch?.invitations.map((entry) => entry.id)).toEqual(["inv-expired"]);
    expect(calm?.invitations.map((entry) => entry.id)).toEqual(["inv-accepted", "inv-revoked"]);
    expect(calm?.employees[0]).toMatchObject({
      id: STAFF_A,
      createdBy: ADMIN,
      updatedBy: ADMIN,
      updatedAt: "2026-02-01T00:00:00.000Z",
      version: 4,
    });
    expect(calm?.membership?.tooltipToursCompleted).toEqual({ schedule: true });
  });

  it("carries each organization's own labels and names", async () => {
    const person = await buildPersonRecordForUser(fakeClient(), USER, ["owner"]);
    const calm = person?.organizations.find((organization) => organization.org.id === ORG_A);
    const birch = person?.organizations.find((organization) => organization.org.id === ORG_B);

    expect(calm?.terminology).toEqual({
      focusAreaLabel: "Wings",
      certificationLabel: "Certifications",
      roleLabel: "Roles",
      departmentLabel: "Units",
    });
    expect(calm?.names).toEqual({
      departments: { 3: "Nursing" },
      focusAreas: { 5: "East Wing", 6: "Annex", 7: "Old Wing" },
      roles: { 8: "Charge" },
      certifications: {},
      order: { departments: [3], focusAreas: [7, 6, 5] },
      administrativeTeams: [{ id: 3, name: "Nursing" }],
    });
    // Only what's still in use can be given to someone, in the organization's order.
    expect(calm?.choices.focusAreas.map((area) => area.name)).toEqual(["Annex", "East Wing"]);
    expect(calm?.choices.roles.map((role) => role.name)).toEqual(["Charge"]);
    expect(calm?.absenceTypes.map((type) => type.name)).toEqual(["Vacation"]);
    expect(birch?.absenceTypes).toEqual([]);
    expect(birch?.names.departments).toEqual({ 4: "Kitchen" });
    expect(birch?.names.certifications).toEqual({ 2: "RN" });
  });

  it("resolves actors to emails in one call (F-92)", async () => {
    const client = fakeClient();
    const person = await buildPersonRecordForUser(client, USER, ["owner"]);
    expect(person?.actors).toEqual({
      [ADMIN]: "admin@example.com",
      [GRIDMASTER]: "gm@dubgrid.com",
    });
    const rpc = (client as unknown as { rpc: ReturnType<typeof vi.fn> }).rpc;
    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("gridmaster_user_emails", {
      p_user_ids: expect.arrayContaining([ADMIN, GRIDMASTER]),
    });
  });

  it("still loads the record when actor names are unavailable", async () => {
    const person = await buildPersonRecordForUser(
      fakeClient(fixtures(), null, { message: "function does not exist" }),
      USER,
      ["owner"],
    );
    expect(person?.actors).toEqual({});
    expect(person?.account?.email).toBe("ada@example.com");
  });

  it("gathers two-factor, known devices, sessions, push devices and calendar feeds", async () => {
    const person = await buildPersonRecordForUser(fakeClient(), USER, ["owner"]);

    expect(person?.security).toEqual({
      twoFactor: {
        enabled: true,
        reenrollRequiredAt: "2026-09-26T09:00:00.000Z",
        factors: [
          {
            id: "factor-1",
            type: "totp",
            name: "Phone",
            status: "verified",
            createdAt: "2026-02-01T00:00:00.000Z",
            lastUsedAt: "2026-09-25T08:00:00.000Z",
          },
        ],
      },
      knownDevices: [
        {
          id: "dev-1",
          platform: "ios",
          firstSeenAt: "2026-09-01T00:00:00.000Z",
          lastSeenAt: "2026-09-20T00:00:00.000Z",
        },
      ],
    });
    expect(person?.sessions).toEqual({
      sessions: [
        {
          id: "ses-1",
          orgId: ORG_A,
          platform: "web",
          deviceLabel: "Macintosh",
          browser: "Chrome 151",
          appVersion: null,
          location: "Athens, GR",
          createdAt: "2026-09-25T00:00:00.000Z",
          lastActiveAt: "2026-09-26T08:00:00.000Z",
        },
      ],
      pushDevices: [
        {
          id: "push-1",
          orgId: ORG_A,
          platform: "ios",
          lastSeenAt: "2026-09-26T07:00:00.000Z",
          disabledAt: null,
          createdAt: "2026-09-02T00:00:00.000Z",
        },
      ],
      calendarFeeds: [
        { id: "feed-1", orgId: ORG_A, issuedAt: "2026-09-03T00:00:00.000Z", revokedAt: null },
      ],
    });
  });

  it("never carries a token, an IP address or an IP hash", async () => {
    const serialized = JSON.stringify(
      await buildPersonRecordForUser(fakeClient(), USER, ["owner"]),
    );
    for (const secret of [
      "secret-device-hash",
      "192.0.2.77",
      "secret-refresh-hash",
      "auth-session-1",
      "ExponentPushToken",
      "secret-feed-hash",
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).not.toContain("secret-invitation-token");
    expect(serialized).not.toContain("203.0.113.9");
    expect(serialized).not.toContain("198.51.100.4");
    expect(serialized).not.toContain("abc123hash");
  });

  it("refuses a Gridmaster and an unknown account", async () => {
    expect(await buildPersonRecordForUser(fakeClient(), GRIDMASTER, ["owner"])).toBeNull();
    expect(
      await buildPersonRecordForUser(fakeClient(), "99999999-9999-4999-8999-999999999999", [
        "owner",
      ]),
    ).toBeNull();
  });

  it("fails rather than reading an Auth outage as no account", async () => {
    await expect(
      buildPersonRecordForUser(fakeClient(fixtures(), { message: "timeout", status: 504 }), USER, [
        "owner",
      ]),
    ).rejects.toMatchObject({ status: 504 });
  });

  it("omits an ended impersonation", async () => {
    const tables = fixtures();
    tables.impersonation_sessions[0].ended_at = "2026-09-26T10:05:00.000Z";
    const person = await buildPersonRecordForUser(fakeClient(tables), USER, ["owner"]);
    expect(person?.liveImpersonation).toBeNull();
  });
});

describe("buildPersonRecordForStaff", () => {
  it("returns an unlinked record with its invitations and no account", async () => {
    const person = await buildPersonRecordForStaff(fakeClient(), UNLINKED, ["owner"]);

    expect(person?.account).toBeNull();
    expect(person?.profile).toBeNull();
    expect(person?.loginLock).toBeNull();
    expect(person?.security).toBeNull();
    expect(person?.sessions).toBeNull();
    expect(person?.organizations).toHaveLength(1);
    expect(person?.organizations[0]).toMatchObject({ org: { id: ORG_B }, membership: null });
    expect(person?.organizations[0].employees[0]).toMatchObject({ firstName: "Grace" });
    expect(person?.organizations[0].invitations.map((entry) => entry.id)).toEqual(["inv-grace"]);
  });

  it("leaves out the person's own Test Sandbox", async () => {
    const tables = fixtures();
    tables.organizations[1].workspace_kind = "sandbox";
    const person = await buildPersonRecordForUser(fakeClient(tables), USER, ["owner"]);
    expect(person?.organizations.map((organization) => organization.org.id)).toEqual([ORG_A]);
  });

  it("resolves a linked record to its account", async () => {
    const person = await buildPersonRecordForStaff(fakeClient(), STAFF_A, ["owner"]);
    expect(person?.account?.userId).toBe(USER);
  });

  it("returns null for a Test Sandbox clone", async () => {
    const tables = fixtures();
    tables.employees[1].organizations = { workspace_kind: "sandbox" };
    expect(await buildPersonRecordForStaff(fakeClient(tables), UNLINKED, ["owner"])).toBeNull();
  });

  it("returns null for an unknown record", async () => {
    expect(
      await buildPersonRecordForStaff(fakeClient(), "99999999-9999-4999-8999-999999999999", [
        "owner",
      ]),
    ).toBeNull();
  });
});
