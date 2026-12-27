import { ApiResponseError } from "@dubgrid/api-client";
import { describe, expect, it } from "vitest";
import { isAppOutageError, webScheduleUrl } from "./app-outage";

describe("isAppOutageError", () => {
  it("knows the server's answer while the app is switched off", () => {
    expect(isAppOutageError(new ApiResponseError("Off", 503, { code: "app_unavailable" }))).toBe(
      true,
    );
  });

  it("ignores every other failure", () => {
    expect(isAppOutageError(new ApiResponseError("Busy", 503, null))).toBe(false);
    expect(isAppOutageError(new ApiResponseError("Off", 403, { code: "app_unavailable" }))).toBe(
      false,
    );
    expect(isAppOutageError(new Error("offline"))).toBe(false);
  });
});

describe("webScheduleUrl", () => {
  it("opens the organization's own address", () => {
    expect(webScheduleUrl("https://www.dubgrid.com/", "calmhaven")).toBe(
      "https://calmhaven.dubgrid.com/schedule",
    );
  });

  it("opens sign-in when the organization or its address isn't known", () => {
    expect(webScheduleUrl("https://www.dubgrid.com", null)).toBe("https://www.dubgrid.com/login");
    expect(webScheduleUrl("http://192.168.1.10:3000", "calmhaven")).toBe(
      "http://192.168.1.10:3000/login",
    );
  });
});
