import type { Client } from "pg";

/** Makes these accounts Administrators, or Owners, inside the caller's transaction. */
export async function makePlatformLeads(
  db: Client,
  userIds: string[],
  role: "owner" | "administrator" = "administrator",
): Promise<void> {
  await db.query(`UPDATE public.profiles SET org_id = NULL WHERE id = ANY ($1)`, [userIds]);
  await db.query(
    `INSERT INTO public.platform_leads (user_id, role) SELECT unnest($1::uuid[]), $2
     ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role`,
    [userIds, role],
  );
}
