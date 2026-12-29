import type { z } from "zod";

/**
 * Where a newer server's unknown value goes instead of failing the page
 * (F-333), by the end of its path without list positions. `at` is the field
 * that takes `value`, when that isn't the unknown one itself. A role falls to
 * the lowest, never to one that grants anything. A field not named here drops
 * the list row it sits in.
 */
const NEUTRAL_VALUES: ReadonlyArray<{ path: string; at?: string; value: unknown }> = [
  { path: "effectiveRole", value: "user" },
  { path: "orgRole", value: "user" },
  { path: "roleToAssign", value: "user" },
  { path: "platformRole", value: "none" },
  { path: "linkedEmployee.status", value: "inactive" },
  { path: "employee.status", value: "inactive" },
  { path: "person.status", value: "inactive" },
  { path: "employeeStatus", value: null },
  { path: "plannedStatus", value: null },
  { path: "employmentType", value: undefined },
  { path: "shiftDisplayMode", value: "name" },
  { path: "openShiftVisibility.coverageGap", value: "hidden" },
  { path: "openShiftVisibility.calloff", value: "hidden" },
  { path: "active.platform", value: null },
  { path: "stale.platform", value: null },
  // A shift stays on the schedule without the change it can't describe.
  { path: "change.kind", at: "change", value: null },
  { path: "shiftChange.*", at: "shiftChange", value: undefined },
  { path: "approval", value: null },
  { path: "history.by", value: null },
  { path: "urgency", value: null },
  { path: "daily.status", value: "none" },
  { path: "coverageWindow", value: undefined },
  { path: "priority", value: "normal" },
  // Billing's own state; every other `state` is an object.
  { path: "state", value: "unavailable" },
];

const DROPPED = Symbol("dropped");

type Container = Record<PropertyKey, unknown>;

function valueAt(root: unknown, path: readonly PropertyKey[]): unknown {
  return path.reduce<unknown>(
    (node, key) =>
      node !== null && typeof node === "object" ? (node as Container)[key] : undefined,
    root,
  );
}

function setAt(root: unknown, path: readonly PropertyKey[], value: unknown): void {
  const parent = valueAt(root, path.slice(0, -1));
  if (parent !== null && typeof parent === "object") {
    (parent as Container)[path[path.length - 1]!] = value;
  }
}

/** The end of the path the rule's field sits at, or null when the rule isn't about this path. */
function neutralFieldEnd(
  path: readonly PropertyKey[],
  rule: (typeof NEUTRAL_VALUES)[number],
): number | null {
  const names = path.filter((key) => typeof key !== "number").map(String);
  const matches = rule.path.endsWith(".*")
    ? names.slice(0, -1).includes(rule.path.slice(0, -2))
    : `.${names.join(".")}`.endsWith(`.${rule.path}`);
  if (!matches) return null;
  return rule.at === undefined ? path.length : path.lastIndexOf(rule.at) + 1;
}

function withoutDropped(node: unknown): unknown {
  if (Array.isArray(node)) return node.filter((row) => row !== DROPPED).map(withoutDropped);
  if (node === null || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, withoutDropped(value)]),
  );
}

/**
 * Reads a server's answer, neutralizing or dropping the values this version
 * doesn't know. Anything else wrong with it still throws.
 */
export function parseResponse<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.output<Schema> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const readable: unknown = JSON.parse(JSON.stringify(value ?? null));
  for (const { code, path } of result.error.issues) {
    if (code !== "invalid_value" && code !== "invalid_union") continue;
    if (typeof valueAt(readable, path) !== "string") continue;

    const rule = NEUTRAL_VALUES.find((candidate) => neutralFieldEnd(path, candidate) !== null);
    if (rule) {
      setAt(readable, path.slice(0, neutralFieldEnd(path, rule)!), rule.value);
      continue;
    }
    const row = path.findLastIndex((key) => typeof key === "number");
    if (row >= 0) setAt(readable, path.slice(0, row + 1), DROPPED);
  }
  return schema.parse(withoutDropped(readable));
}
