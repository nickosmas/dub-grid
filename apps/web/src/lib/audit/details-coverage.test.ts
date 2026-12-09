import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS } from "./registry";
import { describeAction, formatDetails } from "@/lib/activity-log-utils";
import localRows from "./__fixtures__/local-audit-rows.json";

const RAW_KEY = /[a-z][A-Z]|_[a-z]|^[a-z]/;

describe("every audited action reads as words", () => {
  it("gives every action its own detail rows, so none falls back to raw keys", () => {
    const missing = Object.entries(AUDIT_ACTIONS)
      .filter(([, spec]) => !spec.details)
      .map(([action]) => action);
    expect(missing).toEqual([]);
  });

  it.each(localRows.map((row) => [row.action, row] as const))(
    "%s renders no raw key, id or no-op change",
    (_action, row) => {
      const entry = {
        ...row,
        details: row.details as Record<string, unknown>,
        targetLabel: "Alex Rivera",
        createdAt: "2026-12-09T17:00:00Z",
      };
      const headline = describeAction(entry);
      expect(headline).not.toMatch(/\b[a-z]+_[a-z_]+\b|\b[a-z]+[A-Z][a-zA-Z]*\b/);
      for (const item of formatDetails(entry)) {
        expect(item.label, `${row.action} label`).not.toMatch(RAW_KEY);
        expect(item.value, `${row.action} value`).not.toMatch(/\[object Object\]|undefined|NaN/);
        expect(item.value.replace(/\S+@\S+/g, ""), `${row.action} value`).not.toMatch(
          /\b[a-z]+_[a-z_]+\b/,
        );
        if (item.before !== undefined) expect(item.before).not.toBe(item.after);
      }
    },
  );
});
