import { describe, it, expect } from "vitest";
import {
  DEFAULT_ERROR_FALLBACK,
  NETWORK_ERROR_MESSAGE,
  formatClientErrorMessage,
  getErrorMessage,
  getOrgUnavailableMessage,
  isAuthorizationError,
  isNetworkConnectionError,
  isTechnicalErrorMessage,
  translateErrorMessage,
} from "./index";

// ── getErrorMessage ──────────────────────────────────────────────────────────

describe("getErrorMessage", () => {
  it("extracts the message from an Error instance", () => {
    expect(getErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("extracts the message from an object with a string message", () => {
    expect(getErrorMessage({ message: "obj error" })).toBe("obj error");
  });

  it("returns null for an object with a non-string message", () => {
    expect(getErrorMessage({ message: 42 })).toBeNull();
  });

  it("returns a plain string directly", () => {
    expect(getErrorMessage("plain error")).toBe("plain error");
  });

  it("trims surrounding whitespace and treats blank as null", () => {
    expect(getErrorMessage("  spaced  ")).toBe("spaced");
    expect(getErrorMessage("   ")).toBeNull();
  });

  it("returns null for null and undefined", () => {
    expect(getErrorMessage(null)).toBeNull();
    expect(getErrorMessage(undefined)).toBeNull();
  });

  it("returns null for ZodError-shaped objects so the fallback wins", () => {
    const zodErrorByName = Object.assign(new Error("[{...}]"), {
      name: "ZodError",
      issues: [{ code: "invalid_type", path: ["foo"], message: "Required" }],
    });
    expect(getErrorMessage(zodErrorByName)).toBeNull();

    const duckTypedZodError = {
      message: "[{...}]",
      issues: [{ code: "invalid_type", path: ["foo"], message: "Required" }],
    };
    expect(getErrorMessage(duckTypedZodError)).toBeNull();
  });
});

// ── formatClientErrorMessage ─────────────────────────────────────────────────

describe("formatClientErrorMessage", () => {
  it("rewrites the database's termination guard into the platform-team message", () => {
    expect(
      formatClientErrorMessage(
        new Error(
          "ACCOUNT_TERMINATED: this account was terminated by the platform team and cannot rejoin an organization until a gridmaster reinstates it",
        ),
        "fallback",
      ),
    ).toBe("We closed this account, so it can't be added. Contact us if it should be reopened.");
  });

  it("passes through a plain, non-technical raw message", () => {
    expect(formatClientErrorMessage(new Error("boom"), "fallback")).toBe("boom");
  });

  it("returns the fallback when there is no message to show", () => {
    expect(formatClientErrorMessage(null, "fallback")).toBe("fallback");
    expect(formatClientErrorMessage(undefined, "fallback")).toBe("fallback");
    expect(formatClientErrorMessage({ message: 42 }, "fallback")).toBe("fallback");
  });

  it("uses the default fallback when none is provided", () => {
    expect(formatClientErrorMessage(null)).toBe(DEFAULT_ERROR_FALLBACK);
  });

  it("rewrites known auth errors into friendly copy", () => {
    expect(formatClientErrorMessage(new Error("Invalid login credentials"), "fallback")).toBe(
      "Check your email and password and try again.",
    );
  });

  it("refuses an email another account holds without saying so", () => {
    expect(
      formatClientErrorMessage(
        new Error("A user with this email address has already been registered"),
        "fallback",
      ),
    ).toBe("We can't use that email. Try a different one.");
  });

  it("rewrites duplicate open-shift volunteering into friendly copy", () => {
    expect(
      formatClientErrorMessage(
        new Error("You already volunteered for this open shift"),
        "fallback",
      ),
    ).toBe("You already volunteered for this open shift.");
  });

  it("rewrites invitation email delivery failures into friendly copy", () => {
    expect(
      formatClientErrorMessage(
        new Error("Invitation email could not be sent. Try again."),
        "fallback",
      ),
    ).toBe("Couldn't send that invitation email. Try again.");
  });

  it("returns the canonical network message for connectivity failures", () => {
    expect(formatClientErrorMessage(new Error("Failed to fetch"), "fallback")).toBe(
      NETWORK_ERROR_MESSAGE,
    );
    expect(formatClientErrorMessage(new Error("Network request failed"), "fallback")).toBe(
      NETWORK_ERROR_MESSAGE,
    );
  });

  it("hides technical/backend leaks behind the fallback", () => {
    expect(
      formatClientErrorMessage(
        new Error("PGRST204 schema cache miss on column org_id"),
        "Couldn't load the schedule.",
      ),
    ).toBe("Couldn't load the schedule.");
    expect(
      formatClientErrorMessage(
        new Error("duplicate key value violates unique constraint"),
        "fallback",
      ),
    ).toBe("fallback");
  });

  it("hides ZodError dumps behind the fallback", () => {
    const zodError = Object.assign(
      new Error(
        '[{"code":"invalid_type","expected":"boolean","received":"undefined","path":["permissions","canEditScheduleIndicators"],"message":"Required"}]',
      ),
      {
        name: "ZodError",
        issues: [
          {
            code: "invalid_type",
            expected: "boolean",
            received: "undefined",
            path: ["permissions", "canEditScheduleIndicators"],
            message: "Required",
          },
        ],
      },
    );
    expect(formatClientErrorMessage(zodError, "Couldn't load the schedule.")).toBe(
      "Couldn't load the schedule.",
    );
  });

  it("hides raw JSON-issue strings carried by non-Error wrappers", () => {
    const rawIssueDump =
      '[{"code":"invalid_type","expected":"boolean","received":"undefined","path":["permissions","canEditScheduleIndicators"],"message":"Required"}]';
    expect(formatClientErrorMessage(rawIssueDump, "fallback")).toBe("fallback");
    expect(formatClientErrorMessage(new Error(rawIssueDump), "fallback")).toBe("fallback");
  });

  it("preserves intentional organization-unavailable gate copy", () => {
    const error = new Error(
      "Organization unavailable. Sign in on the web to finish organization setup.",
    );
    expect(formatClientErrorMessage(error, "fallback")).toBe(
      "Organization unavailable. Sign in on the web to finish organization setup.",
    );
  });
});

// ── detection helpers ────────────────────────────────────────────────────────

describe("isNetworkConnectionError", () => {
  it("detects connectivity failures across web and mobile phrasings", () => {
    expect(
      isNetworkConnectionError(
        new Error("Couldn't reach the mobile backend at https://dubgrid.com"),
      ),
    ).toBe(true);
    expect(isNetworkConnectionError(new Error("Failed to fetch"))).toBe(true);
    expect(isNetworkConnectionError(new Error("connection refused"))).toBe(true);
  });

  it("returns false for unrelated errors", () => {
    expect(isNetworkConnectionError(new Error("Invalid login credentials"))).toBe(false);
    expect(isNetworkConnectionError(null)).toBe(false);
  });
});

describe("isAuthorizationError", () => {
  it("detects permission failures", () => {
    expect(isAuthorizationError(new Error("Unauthorized"))).toBe(true);
    expect(isAuthorizationError(new Error("permission denied for table"))).toBe(true);
  });

  it("returns false for unrelated errors", () => {
    expect(isAuthorizationError(new Error("boom"))).toBe(false);
    expect(isAuthorizationError(null)).toBe(false);
  });
});

describe("getOrgUnavailableMessage", () => {
  it("returns the verbatim message for organization-unavailable gates", () => {
    const error = new Error(
      "Organization unavailable. Sign in on the web to finish organization setup.",
    );
    expect(getOrgUnavailableMessage(error)).toBe(
      "Organization unavailable. Sign in on the web to finish organization setup.",
    );
  });

  it("returns null for any other error", () => {
    expect(getOrgUnavailableMessage(new Error("boom"))).toBeNull();
    expect(getOrgUnavailableMessage(null)).toBeNull();
  });
});

// ── translation primitives ───────────────────────────────────────────────────

describe("translateErrorMessage", () => {
  it("returns friendly copy for a known pattern", () => {
    expect(translateErrorMessage("Overlapping shift detected")).toBe(
      "You already have a shift during that time.",
    );
  });

  it("returns null for an unknown message", () => {
    expect(translateErrorMessage("totally novel error")).toBeNull();
  });

  it.each([
    ["pending_approval", "This request was already accepted. It's waiting for a manager."],
    ["approved", "This request was already approved."],
    ["rejected", "This request was already declined."],
    ["cancelled", "This request was canceled."],
    ["expired", "This request expired."],
  ])("says what became of a request that is now %s", (status, message) => {
    expect(translateErrorMessage(`Request is no longer open (status: ${status})`)).toBe(message);
  });

  it("tells a second manager what the first decided", () => {
    expect(translateErrorMessage("Request is not pending approval (status: approved)")).toBe(
      "This request was already approved.",
    );
    expect(translateErrorMessage("Request is not pending approval (status: open)")).toBe(
      "Nobody has accepted this request, so there's nothing to approve yet.",
    );
  });
});

describe("isTechnicalErrorMessage", () => {
  it("flags backend/infra leaks", () => {
    expect(isTechnicalErrorMessage("PGRST301 row-level security violation")).toBe(true);
    expect(isTechnicalErrorMessage("invalid input syntax for type uuid")).toBe(true);
  });

  it("flags Postgres/driver connection and timeout failures", () => {
    expect(isTechnicalErrorMessage("canceling statement due to statement timeout")).toBe(true);
    expect(isTechnicalErrorMessage("Connection terminated unexpectedly")).toBe(true);
    expect(isTechnicalErrorMessage("server closed the connection unexpectedly")).toBe(true);
    expect(isTechnicalErrorMessage('too many connections for role "app_user"')).toBe(true);
    expect(isTechnicalErrorMessage("connect ECONNREFUSED 127.0.0.1:5432")).toBe(true);
  });

  it("does not flag plain human-readable messages", () => {
    expect(isTechnicalErrorMessage("That shift has already started")).toBe(false);
  });
});

describe("schedule area messages", () => {
  it.each([
    [
      "Cannot approve: volunteer is no longer assigned to the required focus area",
      "Someone on this request isn't in the schedule area the shift needs.",
    ],
    [
      "Cannot approve: requester is not eligible for the target shift focus area",
      "Someone on this request isn't in the schedule area the shift needs.",
    ],
    [
      "Target employee is not eligible for the requester shift focus area",
      "Your teammate isn't in the schedule area your shift needs.",
    ],
    [
      "Requester is no longer eligible for your shift focus area",
      "Your teammate isn't in the schedule area your shift needs.",
    ],
    [
      "Requester is not eligible for the target shift focus area",
      "You aren't in the schedule area your teammate's shift needs.",
    ],
    [
      "You are no longer eligible for the requester shift focus area",
      "You aren't in the schedule area this shift needs.",
    ],
    [
      "You are not assigned to the focus area required for this shift",
      "You aren't in the schedule area this shift needs.",
    ],
    [
      "Cannot approve: The other person does not qualify for the shift they would take over",
      "Someone on this request doesn't qualify for the shift they would take.",
    ],
    [
      "The other person does not qualify for the shift they would take over",
      "Your teammate doesn't qualify for your shift.",
    ],
    [
      "The requester does not qualify for the shift they would take over",
      "You don't qualify for your teammate's shift.",
    ],
    [
      "You do not meet the eligibility requirements for this shift",
      "You don't qualify for this shift.",
    ],
    [
      "Selected job focus areas must belong to the selected scheduled departments",
      "Choose schedule areas from the departments this job belongs to.",
    ],
  ])("rewrites %j", (raw, shown) => {
    expect(formatClientErrorMessage(new Error(raw), "fallback")).toBe(shown);
  });
});
