// @vitest-environment node
import { createElement } from "react";
import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import { DomainReminderEmail, type DomainReminderOrganization } from "./DomainReminderEmail";

async function text(organizations: DomainReminderOrganization[]) {
  const rendered = await render(
    createElement(DomainReminderEmail, { organizations, logoUrl: "https://app.test" }),
    { plainText: true },
  );
  return rendered.replace(/\s+/g, " ");
}

describe("DomainReminderEmail", () => {
  it("names one organization's domain with a button to sign in", async () => {
    const body = await text([
      { name: "Calm Haven", domain: "calmhaven", url: "https://calmhaven.dubgrid.com" },
    ]);

    expect(body).toContain("Your organization's domain");
    // The domain alone, as typed at sign-in, never the web address.
    expect(body).toContain("Calm Haven calmhaven");
    expect(body).not.toContain("calmhaven.dubgrid.com Calm");
    expect(body).toContain("when DubGrid asks for your organization's domain");
    expect(body).toContain("Sign in to Calm Haven");
  });

  it("lists every organization's domain, with no single button", async () => {
    const body = await text([
      { name: "Calm Haven", domain: "calmhaven", url: "https://calmhaven.dubgrid.com" },
      { name: "Maple Grove Care", domain: "maplegrove", url: "https://maplegrove.dubgrid.com" },
    ]);

    expect(body).toContain("Your organizations' domains");
    expect(body).toContain("Maple Grove Care maplegrove");
    expect(body).not.toContain("Sign in to");
    expect(body).not.toMatch(/workspace/i);
  });
});
