import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyDemoAction, matchesDemoCondition } from "./landing-demo-state";

const captures = path.resolve(__dirname, "captures");
const pictures: Record<string, string> = {
  ...JSON.parse(readFileSync(path.join(captures, "pictures.json"), "utf8")),
  ...JSON.parse(readFileSync(path.join(captures, "builder-stages.json"), "utf8")),
};

describe("landing demo state", () => {
  it("applies every part of an action and keeps the rest", () => {
    expect(applyDemoAction({ sw: "y", m2: "n" }, "cl=y&m2=")).toEqual({ sw: "y", cl: "y", m2: "" });
  });

  it("needs every part of a condition, an absent key counting as empty", () => {
    expect(matchesDemoCondition({}, "sw=")).toBe(true);
    expect(matchesDemoCondition({ cl: "y" }, "cl=y&m2=")).toBe(true);
    expect(matchesDemoCondition({ cl: "y", m2: "y" }, "cl=y&m2=")).toBe(false);
  });

  it("needs any key of an either-or condition", () => {
    expect(matchesDemoCondition({}, "sw|cl")).toBe(false);
    expect(matchesDemoCondition({ cl: "y" }, "sw|cl")).toBe(true);
  });
});

describe("landing captures", () => {
  it("start with exactly the pieces their first state shows", () => {
    for (const [name, html] of Object.entries(pictures)) {
      for (const [, condition, rest] of html.matchAll(/data-if="([^"]+)"([^>]*)>/g)) {
        const shown = matchesDemoCondition({}, condition.replaceAll("&amp;", "&"));
        expect(!rest.includes("hidden"), `${name}: ${condition}`).toBe(shown);
      }
    }
  });

  it("show only invented people and no real organization", () => {
    for (const [name, html] of Object.entries(pictures)) {
      const text = html.replace(/<[^>]+>/g, " ");
      expect(text.match(/\bQA\b|Kosmas|Calm Haven|Arden Wood|@|localhost/i), name).toBeNull();
      expect(html.match(/<script|<iframe|\son\w+=|javascript:/i), name).toBeNull();
    }
  });
});
