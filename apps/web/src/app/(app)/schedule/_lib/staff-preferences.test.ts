import { describe, expect, it } from "vitest";
import {
  jobPreferencesByPerson,
  preferencesKeyOf,
  shiftPreferencesByPerson,
} from "./staff-preferences";

const keyOf = (
  shift: Parameters<typeof shiftPreferencesByPerson>[0],
  job: Parameters<typeof jobPreferencesByPerson>[0] = [],
) => preferencesKeyOf({ shift: shiftPreferencesByPerson(shift), job: jobPreferencesByPerson(job) });

describe("preferencesKeyOf", () => {
  const ana = { employeeId: "ana", mode: "only" as const, shiftIds: [1, 2] };
  const ben = { employeeId: "ben", mode: "prefers" as const, shiftIds: [3] };

  it("stays the same when only the order differs", () => {
    expect(keyOf([ana, ben])).toBe(keyOf([ben, { ...ana, shiftIds: [2, 1] }]));
  });

  it("changes with the setting, the choices, the person or the kind", () => {
    const keys = [
      keyOf([]),
      keyOf([ana]),
      keyOf([{ ...ana, mode: "prefers" }]),
      keyOf([{ ...ana, shiftIds: [1] }]),
      keyOf([{ ...ana, employeeId: "ben" }]),
      keyOf([], [{ employeeId: "ana", mode: "only", jobIds: [1, 2] }]),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});
