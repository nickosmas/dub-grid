import { describe, expect, it } from "vitest";
import { SETUP_STEPS, setupProgress, type SetupStep } from "./setup-progress";

const doneExcept = (...left: SetupStep[]) =>
  Object.fromEntries(SETUP_STEPS.map((step) => [step, !left.includes(step)])) as Record<
    SetupStep,
    boolean
  >;

describe("the step a new organization is on", () => {
  it("is the first one not done, since anything last moved", () => {
    expect(
      setupProgress(doneExcept("publish", "certifications"), [
        "2026-12-01T00:00:00+00:00",
        null,
        "2026-12-05T10:00:00+00:00",
        undefined,
      ]),
    ).toEqual({ step: "certifications", since: "2026-12-05T10:00:00.000Z" });
  });

  it("is none once a schedule is published and everything is set up", () => {
    expect(setupProgress(doneExcept(), ["2026-12-01"])).toBeNull();
  });
});
