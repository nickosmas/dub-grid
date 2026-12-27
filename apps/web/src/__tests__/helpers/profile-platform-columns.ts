import type { Client } from "pg";

/**
 * Puts back the two `profiles` columns that 191 dropped, kept in step with
 * `platform_leads`, inside the caller's transaction. A test that replays a
 * migration from before 191 needs them, since that migration's functions read
 * the role there. Call it before the replay.
 */
export async function restoreProfilePlatformColumns(db: Client): Promise<void> {
  await db.query(`
    ALTER TABLE public.profiles
      ADD COLUMN platform_role public.platform_role NOT NULL DEFAULT 'none',
      ADD COLUMN is_platform_owner BOOLEAN NOT NULL DEFAULT FALSE;
    UPDATE public.profiles AS profile
       SET platform_role = 'gridmaster', is_platform_owner = lead.role = 'owner'
      FROM public.platform_leads AS lead
     WHERE lead.user_id = profile.id;
    CREATE FUNCTION public.mirror_lead_for_replay() RETURNS TRIGGER LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE public.profiles AS profile
         SET platform_role = CASE WHEN lead.role IS NULL THEN 'none' ELSE 'gridmaster' END::public.platform_role,
             is_platform_owner = COALESCE(lead.role = 'owner', FALSE)
        FROM (SELECT COALESCE(NEW.user_id, OLD.user_id) AS id) AS changed
        LEFT JOIN public.platform_leads AS lead ON lead.user_id = changed.id
       WHERE profile.id = changed.id;
      RETURN NULL;
    END;
    $$;
    CREATE TRIGGER mirror_lead_for_replay AFTER INSERT OR UPDATE OR DELETE ON public.platform_leads
      FOR EACH ROW EXECUTE FUNCTION public.mirror_lead_for_replay();
  `);
}
