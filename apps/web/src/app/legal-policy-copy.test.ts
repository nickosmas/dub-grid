// @vitest-environment node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const appRoot = resolve(process.cwd(), "src/app");
const privacyPolicy = readFileSync(resolve(appRoot, "privacy/page.tsx"), "utf8");
const cookiePolicy = readFileSync(resolve(appRoot, "cookie-policy/page.tsx"), "utf8");
const terms = readFileSync(resolve(appRoot, "terms/TermsContent.tsx"), "utf8");

describe("public legal-policy copy", () => {
  it("does not expose the registered-address placeholder", () => {
    expect(privacyPolicy).not.toContain("[REGISTERED ADDRESS]");
    expect(terms).not.toContain("[REGISTERED ADDRESS]");
  });

  it("describes consented analytics and Sentry user context accurately", () => {
    const flat = (page: string) => page.replace(/\s+/g, " ");
    expect(flat(privacyPolicy)).toContain("Sentry the user ID and organization ID");
    expect(flat(privacyPolicy)).toContain(
      "These IDs identify you in an error report, not your name or email address.",
    );
    expect(flat(privacyPolicy)).not.toMatch(/Sentry[^.]*email address/);
    expect(privacyPolicy).not.toContain("anonymized usage data");
    expect(privacyPolicy).not.toContain("Personally identifiable information is not included");
    expect(cookiePolicy).toContain("enable Analytics in its Customize view");
    expect(cookiePolicy).toContain("Cookie-free page-view beacon");
    expect(flat(cookiePolicy)).toContain("Sentry receives the user ID and organization ID");
    expect(flat(cookiePolicy)).not.toContain("user ID and email address");
  });

  it("says the theme cookie waits for a choice", () => {
    expect(cookiePolicy.replace(/\s+/g, " ")).toContain("Set only once you choose an appearance.");
  });

  it("says historical records keep names after a deletion, and nothing that contradicts it", () => {
    const flat = (page: string) => page.replace(/\s+/g, " ");
    expect(flat(terms)).toContain(
      "stay complete and unchanged after your account is closed or your personal data is deleted",
    );
    expect(flat(privacyPolicy)).toContain("Historical records stay as they are.");
    expect(flat(privacyPolicy)).not.toMatch(/anonymizes|retention period for archived records/);
  });

  it("does not promise unverified retention, infrastructure, or historical practices", () => {
    expect(privacyPolicy).not.toContain("encrypted in transit and at rest");
    expect(privacyPolicy).not.toContain("before being purged");
    expect(privacyPolicy).not.toContain("not deleted with your account");
    expect(privacyPolicy).not.toContain("we have not done so in the past twelve months");
    expect(privacyPolicy).not.toContain("US-based service providers");
  });
});
