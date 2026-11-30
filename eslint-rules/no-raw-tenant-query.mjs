/**
 * ESLint rule: server code reaches an organization's table through `orgDb`.
 *
 * The service client bypasses row level security, so every query on a tenant
 * table depends on someone remembering `.eq("org_id", orgId)` (F-202).
 * `orgDb(serviceClient, orgId).table(name)` applies the filter to every read,
 * update and delete and writes inserts into the organization, so a raw
 * `.from("<tenant table>")` is refused where this rule runs.
 *
 *   service.from("jobs").select("id").eq("org_id", orgId);   // refused
 *   orgDb(service, orgId).table("jobs").select("id");        // allowed
 *
 * Code that crosses organizations on purpose (Gridmaster tools, scheduled
 * jobs, sign-in) is listed with its reason in the lint config, not here.
 */

import { TENANT_TABLES } from "./tenant-tables.mjs";

export const noRawTenantQuery = {
  meta: {
    type: "problem",
    docs: {
      description: "Reach an organization's table through orgDb, not a raw .from()",
    },
    schema: [],
    messages: {
      raw: 'Reach {{table}} through orgDb(serviceClient, orgId).query("{{table}}", ...). A raw .from() bypasses row level security with nothing to keep it inside one organization.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property.type !== "Identifier" ||
          callee.property.name !== "from"
        ) {
          return;
        }
        // Array.from("…") and the like aren't queries.
        if (callee.object.type === "Identifier" && callee.object.name === "Array") return;
        const [table] = node.arguments;
        if (table?.type !== "Literal" || !TENANT_TABLES.has(table.value)) return;
        context.report({ node, messageId: "raw", data: { table: table.value } });
      },
    };
  },
};
