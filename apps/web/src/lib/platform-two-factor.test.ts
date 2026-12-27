import { afterEach, describe, expect, it, vi } from "vitest";
import { teamMustEnrollTwoFactor } from "./platform-two-factor";

const env = vi.hoisted(() => ({ VERCEL_ENV: undefined as string | undefined }));
vi.mock("@/lib/env.server", () => ({ serverEnv: env }));

afterEach(() => {
  env.VERCEL_ENV = undefined;
});

describe("teamMustEnrollTwoFactor", () => {
  it.each(["production", "preview"])("asks the whole team for it in %s", (name) => {
    env.VERCEL_ENV = name;
    expect(teamMustEnrollTwoFactor(["owner"], { mfa_enrolled: false })).toBe(true);
    expect(teamMustEnrollTwoFactor(["support"], {})).toBe(true);
    expect(teamMustEnrollTwoFactor(["support"], { mfa_enrolled: "true" })).toBe(true);
    expect(teamMustEnrollTwoFactor(["owner"], { mfa_enrolled: true })).toBe(false);
  });

  it("never asks someone outside the team, or on a local server", () => {
    env.VERCEL_ENV = "production";
    expect(teamMustEnrollTwoFactor([], { mfa_enrolled: false })).toBe(false);
    env.VERCEL_ENV = undefined;
    expect(teamMustEnrollTwoFactor(["owner"], { mfa_enrolled: false })).toBe(false);
  });
});
