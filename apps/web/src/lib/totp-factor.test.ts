import { describe, expect, it } from "vitest";
import { verifiedTotpFactorId } from "./totp-factor";

describe("verifiedTotpFactorId", () => {
  it("picks the verified authenticator from the signed-in user's factors", () => {
    expect(
      verifiedTotpFactorId({
        factors: [
          { id: "pending", factor_type: "totp", status: "unverified" },
          { id: "phone", factor_type: "phone", status: "verified" },
          { id: "app", factor_type: "totp", status: "verified" },
        ],
      }),
    ).toBe("app");
    expect(verifiedTotpFactorId({ factors: [] })).toBeNull();
    expect(verifiedTotpFactorId(null)).toBeNull();
  });
});
