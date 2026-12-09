import { ApiResponseError } from "@dubgrid/api-client";
import { describe, expect, it } from "vitest";
import { isAppUpdateRequiredError } from "./app-update";

describe("isAppUpdateRequiredError", () => {
  it("knows the server's answer to an app below the minimum version", () => {
    expect(
      isAppUpdateRequiredError(
        new ApiResponseError("Update", 426, { code: "app_update_required" }),
      ),
    ).toBe(true);
  });

  it("ignores every other refusal", () => {
    expect(isAppUpdateRequiredError(new ApiResponseError("Nope", 403, { code: "x" }))).toBe(false);
    expect(isAppUpdateRequiredError(new ApiResponseError("Update", 426, null))).toBe(false);
    expect(isAppUpdateRequiredError(new Error("offline"))).toBe(false);
  });
});
