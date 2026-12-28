import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { connectSqlClient, type SqlClient } from "./lib/db-client";
import {
  assertSafeForwardLedger,
  compareMigrationLedger,
  loadMigrationInventory,
  migrationDirectory,
  projectRefFromUrl,
  protectedProductionRefs,
  type LedgerEntry,
} from "./lib/migration-readiness";

interface QualificationRow {
  check_name: string;
  passed: boolean;
  detail: string;
}

export const CHECK_INTRODUCED_BY: Readonly<Record<string, string>> = {
  caller_org_id_validates_live_state: "016",
  scheduler_calloff_function: "019",
  scheduler_calloff_trigger: "019",
  publish_schedule_split_times: "020",
  billing_policy_settings_locked: "076",
  start_trial_for_org_uses_billing_policy: "076",
  billing_pause_readable_by_members: "077",
  payment_grace_readable_by_members: "078",
  lock_alert_notification_type: "078",
  billing_history_locked: "079",
  billing_history_append_only: "079",
  // scheduler_calloff_json_null_safe is deliberately absent: it passes when
  // 019's trigger is missing and fails only when the trigger is present in its
  // original form, which is exactly the state that must never be deferred.
  // Between 019 and 020 every publish that adds a cell fails at the database.
};

export const QUALIFICATION_SQL = `
WITH org_tables_without_rls AS (
  SELECT count(*)::int AS count
  FROM pg_class relation
  JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind = 'r'
    AND EXISTS (
      SELECT 1
      FROM information_schema.columns column_info
      WHERE column_info.table_schema = 'public'
        AND column_info.table_name = relation.relname
        AND column_info.column_name = 'org_id'
    )
    AND NOT relation.relrowsecurity
), billing_tables AS (
  SELECT relation.oid,
         relation.relname,
         relation.relrowsecurity
           AND NOT has_table_privilege('anon', relation.oid, 'SELECT, INSERT, UPDATE, DELETE')
           AND NOT has_table_privilege('authenticated', relation.oid, 'SELECT, INSERT, UPDATE, DELETE')
           AS locked
  FROM pg_class relation
  JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind = 'r'
    AND relation.relname IN (
      'platform_billing_settings', 'subscription_seat_history', 'billing_invoice_events'
    )
), organization_columns AS (
  SELECT attribute.attname,
         has_column_privilege('authenticated', attribute.attrelid, attribute.attnum, 'SELECT')
           AS readable
  FROM pg_attribute attribute
  WHERE attribute.attrelid = to_regclass('public.organizations')
    AND attribute.attname IN ('billing_paused_at', 'payment_grace_started_at')
    AND NOT attribute.attisdropped
), role_departments AS (
  SELECT EXISTS (
    SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '192'
  ) AS dropped
), checks AS (
  SELECT 'org_scoped_tables_have_rls' AS check_name,
         count = 0 AS passed,
         count::text AS detail
  FROM org_tables_without_rls
  UNION ALL
  -- 192 drops both columns, and their two indexes with them.
  SELECT 'legacy_department_array_columns',
         count(*) = CASE WHEN (SELECT dropped FROM role_departments) THEN 0 ELSE 2 END,
         count(*)::text
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name IN ('organization_roles', 'certifications')
    AND column_name = 'department_ids'
  UNION ALL
  SELECT 'legacy_department_indexes',
         count(*) = CASE WHEN (SELECT dropped FROM role_departments) THEN 2 ELSE 4 END,
         count(*)::text
  FROM pg_indexes
  WHERE schemaname = 'public'
    AND indexname IN (
      'organization_roles_org_name_active_unique',
      'idx_organization_roles_department_ids',
      'certifications_org_name_active_unique',
      'idx_certifications_department_ids'
    )
  UNION ALL
  SELECT 'role_certification_columns', count(*) = 2, count(*)::text
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND (
      (table_name = 'organization_roles' AND column_name = 'required_certification_ids')
      OR (table_name = 'organizations' AND column_name = 'use_compact_role_certification_labels')
    )
  UNION ALL
  SELECT 'membership_archive_trigger', count(*) = 1, count(*)::text
  FROM pg_trigger
  WHERE tgname = 'trg_membership_archived' AND NOT tgisinternal
  UNION ALL
  SELECT 'caller_org_id_validates_live_state',
         COALESCE(
           pg_get_functiondef(to_regprocedure('public.caller_org_id()')) LIKE '%organization_memberships%'
           AND pg_get_functiondef(to_regprocedure('public.caller_org_id()')) LIKE '%user_sessions%'
           AND pg_get_functiondef(to_regprocedure('public.caller_org_id()')) NOT LIKE '%COALESCE%',
           false
         ),
         CASE WHEN to_regprocedure('public.caller_org_id()') IS NULL THEN 'missing' ELSE 'present' END
  UNION ALL
  SELECT 'auth_hook_not_publicly_executable',
         NOT has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'EXECUTE'),
         'privilege check'
  UNION ALL
  SELECT 'auth_hook_executable_by_auth_admin',
         has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'EXECUTE'),
         'privilege check'
  UNION ALL
  SELECT 'scheduler_calloff_function',
         to_regprocedure('public.finalize_scheduler_staffed_calloffs()') IS NOT NULL,
         CASE WHEN to_regprocedure('public.finalize_scheduler_staffed_calloffs()') IS NULL
              THEN 'missing' ELSE 'present' END
  UNION ALL
  SELECT 'scheduler_calloff_trigger', count(*) = 1, count(*)::text
  FROM pg_trigger
  WHERE tgname = 'trigger_finalize_scheduler_staffed_calloffs' AND NOT tgisinternal
  UNION ALL
  -- 019 shipped this trigger reading a JSON-null from_state as SQL NULL's
  -- opposite, which failed every publish that added a cell. 020 repairs it.
  -- Absent is fine; present-and-unrepaired is the one state that is broken.
  SELECT 'scheduler_calloff_json_null_safe',
         CASE WHEN to_regprocedure('public.finalize_scheduler_staffed_calloffs()') IS NULL THEN true
              ELSE pg_get_functiondef(to_regprocedure('public.finalize_scheduler_staffed_calloffs()'))
                   LIKE '%jsonb_typeof(NEW.from_state)%' END,
         CASE WHEN to_regprocedure('public.finalize_scheduler_staffed_calloffs()') IS NULL THEN 'absent'
              WHEN pg_get_functiondef(to_regprocedure('public.finalize_scheduler_staffed_calloffs()'))
                   LIKE '%jsonb_typeof(NEW.from_state)%' THEN 'repaired'
              ELSE '019 without 020: publishing a new cell fails' END
  UNION ALL
  -- 020 also stops publish_schedule casting a pipe-delimited per-segment time
  -- to TIME, which failed the publish of a double shift with both segments
  -- timed. Since 075 the body lives in publish_schedule_unguarded behind a
  -- wrapper, so read that when it exists.
  SELECT 'publish_schedule_split_times',
         pg_get_functiondef(COALESCE(
           to_regprocedure('public.publish_schedule_unguarded(uuid,date,date,uuid)'),
           to_regprocedure('public.publish_schedule(uuid,date,date,uuid)')))
           LIKE '%split_part(COALESCE(c->>''toCustomStart''%',
         CASE WHEN pg_get_functiondef(COALESCE(
                     to_regprocedure('public.publish_schedule_unguarded(uuid,date,date,uuid)'),
                     to_regprocedure('public.publish_schedule(uuid,date,date,uuid)')))
                   LIKE '%split_part(COALESCE(c->>''toCustomStart''%'
              THEN 'repaired' ELSE 'casts delimited times to TIME' END
  UNION ALL
  -- 076 and 079 keep the billing policy and history tables away from the
  -- browser roles, which default privileges would otherwise reach.
  SELECT 'billing_policy_settings_locked', count(*) = 1 AND COALESCE(bool_and(locked), false),
         count(*)::text || ' table'
  FROM billing_tables
  WHERE relname = 'platform_billing_settings'
  UNION ALL
  SELECT 'billing_history_locked', count(*) = 2 AND COALESCE(bool_and(locked), false),
         count(*)::text || ' tables'
  FROM billing_tables
  WHERE relname IN ('subscription_seat_history', 'billing_invoice_events')
  UNION ALL
  SELECT 'billing_history_append_only',
         count(*) = 2 AND COALESCE(bool_and(NOT has_table_privilege('service_role', oid,
           'UPDATE, DELETE, TRUNCATE')), false),
         count(*)::text || ' tables'
  FROM billing_tables
  WHERE relname IN ('subscription_seat_history', 'billing_invoice_events')
  UNION ALL
  SELECT 'start_trial_for_org_uses_billing_policy',
         COALESCE(bool_and(
           prosecdef
           AND array_to_string(proconfig, ',') LIKE '%search_path=%'
           AND has_function_privilege('authenticated', oid, 'EXECUTE')
           AND pg_get_functiondef(oid) LIKE '%platform_billing_settings%'
         ), false),
         CASE WHEN count(*) = 0 THEN 'missing' ELSE 'present' END
  FROM pg_proc
  WHERE oid = to_regprocedure('public.start_trial_for_org(uuid)')
  UNION ALL
  SELECT 'billing_pause_readable_by_members',
         count(*) = 1 AND COALESCE(bool_and(readable), false),
         count(*)::text || ' column'
  FROM organization_columns
  WHERE attname = 'billing_paused_at'
  UNION ALL
  SELECT 'payment_grace_readable_by_members',
         count(*) = 1 AND COALESCE(bool_and(readable), false),
         count(*)::text || ' column'
  FROM organization_columns
  WHERE attname = 'payment_grace_started_at'
  UNION ALL
  SELECT 'lock_alert_notification_type',
         COALESCE(bool_and(pg_get_constraintdef(oid) LIKE '%billing_access_locked%'), false),
         count(*)::text || ' constraint'
  FROM pg_constraint
  WHERE conname = 'notifications_type_check'
    AND conrelid = to_regclass('public.notifications')
)
SELECT check_name, passed, detail FROM checks ORDER BY check_name
`;

function resolveConnectionString(projectRef: string): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!process.env.SUPABASE_DB_PASSWORD) {
    throw new Error("DATABASE_URL or SUPABASE_DB_PASSWORD is required for read-only inspection.");
  }
  return `postgresql://postgres.${projectRef}:${encodeURIComponent(
    process.env.SUPABASE_DB_PASSWORD,
  )}@aws-0-us-west-2.pooler.supabase.com:6543/postgres`;
}

async function inspectHealth(): Promise<void> {
  const argumentIndex = process.argv.indexOf("--health-url");
  if (argumentIndex < 0) return;
  const url = process.argv[argumentIndex + 1];
  if (!url) throw new Error("--health-url requires an https URL.");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Health inspection requires https.");
  const response = await fetch(parsed, { signal: AbortSignal.timeout(15_000) });
  console.log(`Application health: HTTP ${response.status} (${response.ok ? "PASS" : "FAIL"})`);
  if (!response.ok) throw new Error("Application health endpoint did not return a success status.");
}

async function inspectDatabase(db: SqlClient, repoRoot: string): Promise<void> {
  const local = loadMigrationInventory(migrationDirectory(repoRoot));
  const { rows: remote } = await db.query<LedgerEntry>(
    "SELECT version::text, name::text FROM supabase_migrations.schema_migrations ORDER BY version",
  );
  const comparison = compareMigrationLedger(local, remote);
  const appliedVersions = new Set(remote.map((entry) => entry.version));
  const expectComplete = process.argv.includes("--expect-complete");

  console.log(`Remote ledger: ${remote.length} entries`);
  console.log(
    `Missing forward migrations: ${
      comparison.missingRemote.length > 0
        ? comparison.missingRemote.map((migration) => migration.version).join(", ")
        : "none"
    }`,
  );
  assertSafeForwardLedger(comparison);

  const { rows: checks } = await db.query<QualificationRow>(QUALIFICATION_SQL);
  for (const check of checks) {
    console.log(`${check.passed ? "PASS" : "FAIL"} ${check.check_name} (${check.detail})`);
  }
  const failures = checks.filter((check) => {
    if (check.passed) return false;
    const introducedBy = CHECK_INTRODUCED_BY[check.check_name];
    if (introducedBy && !appliedVersions.has(introducedBy)) {
      console.log(`DEFER ${check.check_name} (pending migration ${introducedBy})`);
      return false;
    }
    return true;
  });
  if (failures.length > 0) {
    throw new Error(
      `Remote qualification failed: ${failures.map((check) => check.check_name).join(", ")}.`,
    );
  }
  if (expectComplete && comparison.missingRemote.length > 0) {
    throw new Error(
      `Expected a complete ledger, but ${comparison.missingRemote.length} migration(s) remain pending.`,
    );
  }
}

async function main(): Promise<void> {
  const repoRoot = resolve(import.meta.dirname, "..");
  const localMode = process.argv.includes("--local");
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) throw new Error("NEXT_PUBLIC_SUPABASE_URL is required.");
  const projectRef = localMode ? null : projectRefFromUrl(supabaseUrl);
  const classification = localMode
    ? "local development"
    : protectedProductionRefs(process.env.PRODUCTION_PROJECT_REFS).has(projectRef ?? "")
      ? "protected production"
      : "non-production";
  console.log(`Inspecting ${projectRef ?? "local"} (${classification}) using read-only SQL`);

  const db = await connectSqlClient({
    connectionString: localMode
      ? (process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres")
      : resolveConnectionString(projectRef ?? ""),
    projectRef,
  });
  try {
    await inspectDatabase(db, repoRoot);
  } finally {
    await db.end();
  }
  await inspectHealth();
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Unknown inspection failure";
    console.error(`Migration readiness inspection failed: ${message}`);
    process.exitCode = 1;
  });
}
