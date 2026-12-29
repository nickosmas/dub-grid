import { describe, expect, it } from "vitest";
import type { ErrorEvent } from "@sentry/react-native";
import { redactText, scrubBreadcrumb, scrubCrashReport } from "./crash-report-scrub";

const event = (fields: Partial<ErrorEvent>) => ({ type: undefined, ...fields }) as ErrorEvent;

describe("scrubCrashReport", () => {
  it("keeps the person's id alone", () => {
    const report = scrubCrashReport(
      event({ user: { id: "user-1", email: "nurse@example.com", ip_address: "203.0.113.8" } }),
    );
    expect(report?.user).toEqual({ id: "user-1" });
  });

  it("removes emails, tokens and address queries from what the error says", () => {
    const report = scrubCrashReport(
      event({
        message: "Bearer abc.def",
        exception: {
          values: [
            {
              type: "Error",
              value:
                "No nurse@example.com at https://www.dubgrid.com/accept-invite?token=s3cret with eyJhbGci.eyJzdWIi.c2ln",
            },
          ],
        },
      }),
    );
    expect(report?.message).toBe("Bearer [redacted]");
    expect(report?.exception?.values?.[0]?.value).toBe(
      "No [email] at https://www.dubgrid.com/accept-invite with [redacted]",
    );
  });

  it("drops thrown objects, requests and the phone's own name, and keeps its model", () => {
    const report = scrubCrashReport(
      event({
        extra: { __serialized__: { firstName: "Mina" } },
        request: { url: "https://example.com", data: "x" },
        contexts: { device: { name: "Mina's phone", model: "iPhone18,2" } },
      }),
    );
    expect(report).not.toHaveProperty("extra");
    expect(report).not.toHaveProperty("request");
    expect(report?.contexts?.device).toEqual({ model: "iPhone18,2" });
  });

  it("doesn't report a lost connection", () => {
    const hint = { originalException: new TypeError("Network request failed") };
    expect(scrubCrashReport(event({}), hint)).toBeNull();
    expect(scrubCrashReport(event({}), { originalException: new Error("boom") })).not.toBeNull();
  });
});

describe("scrubBreadcrumb", () => {
  it("drops console output and touches", () => {
    expect(scrubBreadcrumb({ category: "console", message: "Mina" })).toBeNull();
    expect(scrubBreadcrumb({ category: "touch", message: "Call Mina" })).toBeNull();
    expect(scrubBreadcrumb({ category: "ui.click", message: "Call Mina" })).toBeNull();
  });

  it("keeps a request's method, status and address only", () => {
    const crumb = scrubBreadcrumb({
      category: "fetch",
      data: {
        method: "GET",
        status_code: 500,
        url: "https://www.dubgrid.com/api/mobile/v1/people?q=mina",
        body: "secret",
      },
    });
    expect(crumb?.data).toEqual({
      method: "GET",
      status_code: 500,
      url: "https://www.dubgrid.com/api/mobile/v1/people",
    });
  });
});

it("leaves ordinary text alone", () => {
  expect(redactText("undefined is not a function (at 3:12 PM)")).toBe(
    "undefined is not a function (at 3:12 PM)",
  );
});
