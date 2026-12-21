// @vitest-environment node
import { createElement } from "react";
import { render } from "@react-email/components";
import { describe, expect, it } from "vitest";
import {
  DomainReminderEmail,
  domainReminderSubject,
  type DomainReminderOrganization,
} from "./DomainReminderEmail";

async function text(organizations: DomainReminderOrganization[]) {
  const rendered = await render(
    createElement(DomainReminderEmail, { organizations, logoUrl: "https://app.test" }),
    { plainText: true },
  );
  return rendered.replace(/\s+/g, " ");
}

const calmHaven = { name: "Calm Haven", domain: "calmhaven", url: "https://calmhaven.dubgrid.com" };
const mapleGrove = {
  name: "Maple Grove Care",
  domain: "maplegrove",
  url: "https://maplegrove.dubgrid.com",
};

describe("DomainReminderEmail", () => {
  it("shows one organization's address with a button to sign in", async () => {
    const body = await text([calmHaven]);

    expect(body).toContain("Your DubGrid domain");
    expect(body).toContain("Calm Haven calmhaven.dubgrid.com");
    expect(body).toContain("Your domain is the highlighted part of your organization's address");
    expect(body).toContain("when DubGrid asks for your organization's domain");
    expect(body).toContain("Sign in to Calm Haven");
  });

  it("highlights the domain within the address", async () => {
    const html = await render(
      createElement(DomainReminderEmail, {
        organizations: [calmHaven],
        logoUrl: "https://app.test",
      }),
    );
    expect(html).toMatch(/class="dg-mark"[^>]*>calmhaven<\/span>\.dubgrid\.com/);
  });

  it("lists every organization with its own sign-in link and no single button", async () => {
    const body = await text([calmHaven, mapleGrove]);

    expect(body).toContain("Your DubGrid domains");
    expect(body).toContain("Maple Grove Care maplegrove.dubgrid.com Sign in");
    expect(body).toContain("https://maplegrove.dubgrid.com/login");
    expect(body).not.toContain("Sign in to");
    expect(body).not.toMatch(/workspace/i);
  });

  it("puts a single organization's domain in the subject, so the notification answers", () => {
    expect(domainReminderSubject([calmHaven])).toBe("Your DubGrid domain is calmhaven");
    expect(domainReminderSubject([calmHaven, mapleGrove])).toBe("Your DubGrid domains");
  });
});
