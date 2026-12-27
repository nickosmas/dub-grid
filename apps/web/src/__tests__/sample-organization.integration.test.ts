// @vitest-environment node

/**
 * The sample organization is whole when it is made: an example for every
 * lesson, staff on a published schedule, and nobody real in it but its owner.
 *
 * Skipped when the local Supabase stack is unreachable.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type User } from "@supabase/supabase-js";
import { Client } from "pg";
import { createSampleOrganization } from "@/features/test-sandbox/sample-organization";
import { deleteSandboxForUser } from "@/features/test-sandbox/server";
import { findUsableSandbox } from "@/lib/sandbox-access";
import { DB_URL, SUPABASE_URL, probeLocalSupabase } from "./helpers/local-supabase-auth";

const LOCAL_DEMO_SERVICE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";
const service = createClient(
  SUPABASE_URL,
  process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_DEMO_SERVICE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

describe.runIf(await probeLocalSupabase()).each(["engineering", "owner"])(
  "the sample organization of %s (live DB)",
  (role) => {
    const memberId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const actor = { id: memberId } as User;
    let db: Client;
    let sample: Awaited<ReturnType<typeof createSampleOrganization>>;

    const count = async (from: string) => {
      const { rows } = await db.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM ${from}`,
        [sample.id],
      );
      return rows[0]!.count;
    };

    beforeAll(async () => {
      db = new Client({ connectionString: DB_URL });
      await db.connect();
      await db.query(
        `INSERT INTO auth.users (id, email, aud, role)
       VALUES ($1, $2, 'authenticated', 'authenticated')`,
        [memberId, `sample-${memberId.slice(0, 8)}@dubgrid.test`],
      );
      await db.query(
        `INSERT INTO public.profiles (id, platform_role, first_name, last_name)
       VALUES ($1, 'none', 'Terry', 'Team')
       ON CONFLICT (id) DO UPDATE SET org_id = NULL, first_name = 'Terry', last_name = 'Team'`,
        [memberId],
      );
      if (role === "owner") {
        await db.query(`UPDATE public.profiles SET platform_role = 'gridmaster' WHERE id = $1`, [
          memberId,
        ]);
      } else {
        await db.query(
          `INSERT INTO public.platform_role_assignments (user_id, role) VALUES ($1, $2)`,
          [memberId, role],
        );
      }
      sample = await createSampleOrganization({ serviceClient: service, actor, sessionId });
    }, 60_000);

    afterAll(async () => {
      await deleteSandboxForUser({ serviceClient: service, actor }).catch(() => undefined);
      await db?.query(`DELETE FROM auth.users WHERE id = $1`, [memberId]);
      await db?.end();
    });

    it("has an example for every lesson and a published schedule", async () => {
      expect(sample.missingLessons).toEqual([]);
      expect(
        await count(
          `public.schedule_cell_snapshots WHERE org_id = $1 AND snapshot_kind = 'published'`,
        ),
      ).toBeGreaterThan(100);
    });

    it("has one account in it, the team member's, and no address anyone could get mail at", async () => {
      expect(await count(`public.organization_memberships WHERE org_id = $1`)).toBe(1);
      expect(await count(`public.employees WHERE org_id = $1 AND user_id IS NOT NULL`)).toBe(1);
      expect(
        await count(
          `public.employees WHERE org_id = $1 AND user_id IS NULL
           AND email <> '' AND email NOT LIKE '%@example.com'`,
        ),
      ).toBe(0);
      expect(await count(`public.invitations WHERE org_id = $1`)).toBe(0);
    });

    it("is made once, however many times it is opened at the same moment", async () => {
      const again = await createSampleOrganization({ serviceClient: service, actor, sessionId });
      expect(again.id).toBe(sample.id);
    });

    it("opens for that sign-in only, and closes with the role", async () => {
      const input = { sandboxOrgId: sample.id, userId: memberId, sessionId };
      await expect(findUsableSandbox(service, input)).resolves.toEqual({
        id: sample.id,
        orgRole: "super_admin",
        isSample: true,
      });
      await expect(
        findUsableSandbox(service, { ...input, sessionId: crypto.randomUUID() }),
      ).resolves.toBeNull();
      await db.query(
        role === "owner"
          ? `UPDATE public.profiles SET platform_role = 'none' WHERE id = $1`
          : `UPDATE public.platform_role_assignments SET role = 'billing' WHERE user_id = $1`,
        [memberId],
      );
      await expect(findUsableSandbox(service, input)).resolves.toBeNull();
    });
  },
);
