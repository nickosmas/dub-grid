import assert from "node:assert/strict";
import test from "node:test";

import { compare, stringLiterals, unorderedLimits } from "./check-integration-row-order.mjs";

test("flags a LIMIT 1 that takes a row in no set order", () => {
  const sql = "SELECT id FROM public.employees WHERE org_id = $1 LIMIT 1";
  assert.equal(unorderedLimits(sql).length, 1);
});

test("accepts a LIMIT 1 after ORDER BY", () => {
  const sql = "SELECT id FROM public.employees WHERE org_id = $1 ORDER BY seniority, id LIMIT 1";
  assert.deepEqual(unorderedLimits(sql), []);
});

test("does not count an ORDER BY inside a nested query", () => {
  const sql = `SELECT id, (SELECT j.id FROM public.jobs j ORDER BY j.id LIMIT 1) AS job
     FROM public.shift_categories WHERE org_id = $1 LIMIT 1`;
  assert.equal(unorderedLimits(sql).length, 1);
});

test("checks a nested query on its own level", () => {
  const sql = `UPDATE public.employees SET status = 'active'
     WHERE id = (SELECT id FROM public.employees WHERE org_id = $1 LIMIT 1)`;
  assert.equal(unorderedLimits(sql).length, 1);
});

test("accepts a query that any row answers", () => {
  assert.deepEqual(unorderedLimits("SELECT 1 FROM public.shift_requests LIMIT 1"), []);
  const exists = "SELECT EXISTS (SELECT id FROM public.jobs WHERE org_id = $1 LIMIT 1)";
  assert.deepEqual(unorderedLimits(exists), []);
});

test("accepts a query marked as matching one row", () => {
  const sql = `SELECT id FROM public.organizations WHERE slug = $1 LIMIT 1 -- one row`;
  assert.deepEqual(unorderedLimits(sql), []);
});

test("does not mistake LIMIT 10 for LIMIT 1", () => {
  assert.deepEqual(unorderedLimits("SELECT id FROM public.jobs LIMIT 10"), []);
});

test("reads string and template literals but skips comments", () => {
  const source = [
    "// SELECT id FROM a LIMIT 1",
    'const a = "double";',
    "const b = 'single';",
    "const c = `multi",
    "line`;",
    "/* block LIMIT 1 */",
  ].join("\n");
  assert.deepEqual(stringLiterals(source), ["double", "single", "multi\nline"]);
});

test("fails only files above the baseline", () => {
  const { over, under } = compare({ "a.ts": 2, "b.ts": 1, "c.ts": 1 }, { "a.ts": 2, "b.ts": 3 });
  assert.deepEqual(over, [{ file: "c.ts", count: 1, allowed: 0 }]);
  assert.deepEqual(under, [{ file: "b.ts", count: 1, allowed: 3 }]);
});
