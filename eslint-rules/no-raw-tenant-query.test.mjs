import { RuleTester } from "eslint";
import { describe, it } from "node:test";
import { noRawTenantQuery } from "./no-raw-tenant-query.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: "module" } }).run(
  "no-raw-tenant-query",
  noRawTenantQuery,
  {
    valid: [
      'orgDb(service, orgId).table("jobs").select("id");',
      'service.from("profiles").select("id").eq("id", userId);',
      'Array.from("jobs");',
      "Array.from(rows);",
      "Buffer.from(body);",
      "supabase.storage.from(bucket).upload(path, file);",
    ],
    invalid: [
      {
        code: 'service.from("jobs").select("id").eq("org_id", orgId);',
        errors: [{ messageId: "raw" }],
      },
      {
        code: 'auth.serviceClient.from("employees").update(row).eq("id", id);',
        errors: [{ messageId: "raw" }],
      },
      {
        code: 'service.from(table).delete().eq("org_id", orgId);',
        errors: [{ messageId: "dynamic" }],
      },
      {
        code: 'auth.serviceClient.from(store.table).select("id");',
        errors: [{ messageId: "dynamic" }],
      },
      {
        code: 'service.from(`jobs`).select("id");',
        errors: [{ messageId: "dynamic" }],
      },
    ],
  },
);
