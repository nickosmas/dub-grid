import { describe, expect, it } from "vitest";
import { parseIncomingLink, routeForIncomingLink } from "./incoming-link";

const TOKEN = "22222222-2222-2222-2222-222222222222";

describe("parseIncomingLink", () => {
  it("reads an invite link from the email", () => {
    expect(
      parseIncomingLink(
        `https://www.dubgrid.com/accept-invite?token=${TOKEN}&email=aisha%40example.com`,
      ),
    ).toEqual({ kind: "invite", token: TOKEN, email: "aisha@example.com" });
  });

  it("reads a password reset link and nothing but a recovery", () => {
    expect(
      parseIncomingLink(
        "https://www.dubgrid.com/auth/verify?token_hash=abc123&type=recovery&next=/reset-password",
      ),
    ).toEqual({ kind: "recovery", tokenHash: "abc123" });
    expect(
      parseIncomingLink("https://www.dubgrid.com/auth/verify?token_hash=abc123&type=email_change"),
    ).toEqual({
      kind: "web",
      url: "https://www.dubgrid.com/auth/verify?token_hash=abc123&type=email_change",
    });
  });

  it("reads the same links through the app's own scheme", () => {
    expect(parseIncomingLink(`dubgridmobile://accept-invite?token=${TOKEN}`)).toEqual({
      kind: "invite",
      token: TOKEN,
      email: null,
    });
    expect(parseIncomingLink("dubgridmobile://auth/verify?type=recovery&token_hash=h")).toEqual({
      kind: "recovery",
      tokenHash: "h",
    });
  });

  it("sends a DubGrid page the app doesn't have to the browser", () => {
    expect(parseIncomingLink("https://www.dubgrid.com/privacy")).toEqual({
      kind: "web",
      url: "https://www.dubgrid.com/privacy",
    });
    expect(parseIncomingLink("https://www.dubgrid.com/accept-invite")).toEqual({
      kind: "web",
      url: "https://www.dubgrid.com/accept-invite",
    });
  });

  it("leaves every other link alone", () => {
    for (const url of [
      "https://evil.example.com/accept-invite?token=x",
      "https://dubgrid.com.evil.example/accept-invite?token=x",
      "http://www.dubgrid.com/accept-invite?token=x",
      "dubgridmobile://alerts/123",
      "/alerts/123",
      "not a url",
    ]) {
      expect(parseIncomingLink(url).kind === "invite").toBe(false);
      expect(["other", "web"]).toContain(parseIncomingLink(url).kind);
    }
    expect(parseIncomingLink("dubgridmobile://alerts/123")).toEqual({ kind: "other" });
  });

  it("survives malformed escapes", () => {
    expect(
      parseIncomingLink(`https://www.dubgrid.com/accept-invite?token=${TOKEN}&email=%E0%A4%A`),
    ).toEqual({
      kind: "invite",
      token: TOKEN,
      email: null,
    });
  });
});

describe("routeForIncomingLink", () => {
  it("opens the invite route and the reset screen", () => {
    expect(routeForIncomingLink({ kind: "invite", token: TOKEN, email: "a+b@x.com" })).toBe(
      `/invite?token=${TOKEN}&email=a%2Bb%40x.com`,
    );
    expect(routeForIncomingLink({ kind: "recovery", tokenHash: "h/1" })).toBe(
      "/reset-password?tokenHash=h%2F1",
    );
    expect(routeForIncomingLink({ kind: "other" })).toBeNull();
    expect(routeForIncomingLink({ kind: "web", url: "https://www.dubgrid.com/" })).toBeNull();
  });
});
