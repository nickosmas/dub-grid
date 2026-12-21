// @vitest-environment node

/**
 * Searching decided requests on the server finds exactly what the apps find
 * among the requests they hold, for every way of saying it. Runs against the
 * local database in an organization of its own, which it deletes.
 *
 * Skipped when the local stack is unreachable.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import {
  applyRequestSearch,
  buildRequestSearchFilter,
  fetchRequestSearchNames,
  type RequestSearchInput,
  type RequestSearchNames,
} from "@dubgrid/data-access";
import {
  parseRequestSearch,
  searchRequests,
  type AbsenceNameMask,
  type SectionableRequest,
} from "@dubgrid/domain";
import { SUPABASE_URL } from "./helpers/local-supabase-auth";

const DB_URL =
  process.env.LOCAL_SUPABASE_DB_URL ?? "postgres://postgres:postgres@127.0.0.1:54322/postgres";
const LOCAL_DEMO_SERVICE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const SERVICE_KEY = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_DEMO_SERVICE_KEY;

async function probeDb(): Promise<boolean> {
  const probe = new Client({ connectionString: DB_URL });
  try {
    await probe.connect();
    await probe.query("SELECT 1 FROM public.shift_requests LIMIT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

const reachable = await probeDb();
const TODAY = "2026-12-21";
const service = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

type Row = SectionableRequest & { names: string[] };

let db: Client;
let orgId: string;
let rows: Row[];
let names: RequestSearchNames;
let employees: Record<string, string>;
let absences: Record<string, number>;

async function insert<T>(sql: string, params: unknown[]): Promise<T> {
  const { rows: inserted } = await db.query(`${sql} RETURNING id`, params);
  return inserted[0].id as T;
}

describe.skipIf(!reachable)("searching decided requests", () => {
  beforeAll(async () => {
    db = new Client({ connectionString: DB_URL });
    await db.connect();
    orgId = await insert(`INSERT INTO public.organizations (name, slug) VALUES ($1, $2)`, [
      "Request search",
      `request-search-${Date.now()}`,
    ]);

    const area: Record<string, number> = {};
    for (const name of ["Skilled Nursing", "Memory Care"]) {
      area[name] = Number(
        await insert(`INSERT INTO public.focus_areas (org_id, name) VALUES ($1, $2)`, [
          orgId,
          name,
        ]),
      );
    }
    const shift: Record<string, number> = {};
    for (const [name, areaName] of [
      ["Day Shift", "Skilled Nursing"],
      ["Night Shift", "Memory Care"],
    ]) {
      shift[name] = Number(
        await insert(
          `INSERT INTO public.shift_categories (org_id, name, focus_area_id) VALUES ($1, $2, $3)`,
          [orgId, name, area[areaName]],
        ),
      );
    }
    const job = Number(
      await insert(
        `INSERT INTO public.jobs (org_id, name, abbr) VALUES ($1, 'Charge Nurse', 'CN')`,
        [orgId],
      ),
    );
    absences = {};
    for (const name of ["Sick", "Vacation"]) {
      absences[name] = Number(
        await insert(`INSERT INTO public.absence_types (org_id, name, label) VALUES ($1, $2, $2)`, [
          orgId,
          name,
        ]),
      );
    }
    employees = {};
    for (const [index, name] of [
      "Kenneth Crawford",
      "Janet Morrison",
      "Diane Patterson",
      "Maria Smith-Jones",
      "Una O'Brien",
      "Sam 100%",
    ].entries()) {
      const [first, ...last] = name.split(" ");
      employees[name] = await insert(
        `INSERT INTO public.employees
           (org_id, first_name, last_name, employee_number, seniority, avatar_color, focus_area_ids)
         VALUES ($1, $2, $3, $4, $4, 1, $5::bigint[])`,
        [orgId, first, last.join(" "), index + 1, Object.values(area)],
      );
    }

    const state = (shiftName: string) => ({
      kind: "worked",
      segments: [{ shiftId: shift[shiftName], jobId: job, position: 0, isMentored: false }],
      focusAreaId: null,
      absenceTypeId: null,
    });
    const areaOf: Record<string, string> = {
      "Day Shift": "Skilled Nursing",
      "Night Shift": "Memory Care",
    };
    const add = async (input: {
      type: "pickup" | "swap" | "calloff";
      status: "approved" | "rejected" | "cancelled" | "expired";
      from: [person: string, day: string, shift: string];
      to?: [person: string, day: string, shift: string];
      absence?: string;
    }): Promise<Row> => {
      const { from, to } = input;
      const id = await insert<string>(
        `INSERT INTO public.shift_requests
           (org_id, type, status, requester_emp_id, requester_shift_date, requester_state,
            target_emp_id, target_shift_date, target_state, absence_type_id,
            created_at, expires_at, resolved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), now() + interval '1 day', now())`,
        [
          orgId,
          input.type,
          input.status,
          employees[from[0]],
          from[1],
          JSON.stringify(state(from[2])),
          to ? employees[to[0]] : null,
          to?.[1] ?? null,
          to ? JSON.stringify(state(to[2])) : null,
          input.absence ? absences[input.absence] : null,
        ],
      );
      return {
        id,
        type: input.type,
        status: input.status,
        requesterEmpId: employees[from[0]],
        requesterName: from[0],
        requesterShiftDate: from[1],
        targetEmpId: to ? employees[to[0]] : null,
        targetName: to?.[0] ?? null,
        targetShiftDate: to?.[1] ?? null,
        createdAt: "2026-12-20T12:00:00Z",
        names: [from, ...(to ? [to] : [])]
          .flatMap(([, , name]) => [name, areaOf[name], "Charge Nurse"])
          .concat(input.absence ?? []),
      };
    };
    rows = [
      await add({
        type: "calloff",
        status: "approved",
        from: ["Kenneth Crawford", "2026-12-24", "Day Shift"],
        absence: "Sick",
      }),
      await add({
        type: "calloff",
        status: "rejected",
        from: ["Maria Smith-Jones", "2026-03-06", "Night Shift"],
        absence: "Vacation",
      }),
      await add({
        type: "swap",
        status: "cancelled",
        from: ["Janet Morrison", "2026-12-26", "Day Shift"],
        to: ["Diane Patterson", "2026-12-28", "Night Shift"],
      }),
      await add({
        type: "pickup",
        status: "expired",
        from: ["Una O'Brien", "2025-12-24", "Night Shift"],
      }),
      await add({
        type: "pickup",
        status: "approved",
        from: ["Sam 100%", "2026-12-22", "Day Shift"],
      }),
    ];
    names = await fetchRequestSearchNames(service, orgId);
  }, 30_000);

  afterAll(async () => {
    if (orgId) await db.query(`DELETE FROM public.organizations WHERE id = $1`, [orgId]);
    await db?.end();
  });

  const onServer = async (
    search: string,
    absenceNames: RequestSearchInput["absenceNames"] = null,
  ): Promise<string[]> => {
    const filter = buildRequestSearchFilter({ search, today: TODAY, names, absenceNames });
    if (filter === false) return [];
    const { data, error } = await applyRequestSearch(
      service
        .from("shift_requests")
        .select(`id${filter?.select ?? ""}` as "id")
        .eq("org_id", orgId)
        .in("status", ["approved", "rejected", "cancelled", "expired"]),
      filter,
    );
    if (error) throw error;
    return (data ?? []).map(({ id }) => id as string).sort();
  };
  const people = (ids: string[]) =>
    rows.filter(({ id }) => ids.includes(id)).map(({ requesterName }) => requesterName);

  it.each([
    "",
    "ken",
    "patterson diane",
    "janet patterson",
    "jones",
    "o\u2019brien",
    "ennet",
    "call-offs",
    "swap",
    "pick up",
    "dec 24",
    "12/24/2026",
    "tomorrow",
    "this weekend",
    "next week",
    "december",
    "mar",
    "friday",
    "christmas eve",
    "feb 30",
    "night",
    "night shift",
    "memory",
    "skilled nursing",
    "charge",
    "sick",
    "approved",
    "expired",
    "canceled",
    "waiting",
    "kenneth call-off dec 24",
    "kenneth swap",
    "diane night swap",
    "maria vacation march",
    "100%",
    "_en",
    "%",
    'a",b)',
    "zzz",
  ])("finds what the apps find for %j", async (search) => {
    const inApp = searchRequests(rows, parseRequestSearch(search, TODAY), (row) => row.names);
    expect(people(await onServer(search))).toEqual(inApp.map((row) => row.requesterName));
  });

  it("never tells a colleague's hidden absence, while your own still finds it", async () => {
    const mask = { absenceTypeId: () => null } as unknown as AbsenceNameMask;
    const [kenneth, maria] = [employees["Kenneth Crawford"], employees["Maria Smith-Jones"]];

    expect(people(await onServer("sick", { mask, employeeId: maria }))).toEqual([]);
    expect(people(await onServer("sick", { mask, employeeId: null }))).toEqual([]);
    expect(people(await onServer("sick", { mask, employeeId: kenneth }))).toEqual([
      "Kenneth Crawford",
    ]);
  });
});
