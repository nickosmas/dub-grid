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
    expect(applyDemoAction({ trade: "done", card: "claim" }, "claim=&card=none")).toEqual({
      trade: "done",
      claim: "",
      card: "none",
    });
  });

  it("needs every part of a condition, an absent key counting as empty", () => {
    expect(matchesDemoCondition({}, "trade=")).toBe(true);
    expect(matchesDemoCondition({ claim: "waiting" }, "claim=waiting&card=")).toBe(true);
    expect(matchesDemoCondition({ claim: "waiting", card: "none" }, "claim=waiting&card=")).toBe(
      false,
    );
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

  it("show one page and at most one card on the Requests phones, whatever was pressed", () => {
    const conditions = (html: string) =>
      [...html.matchAll(/data-if="([^"]+)"/g)].map(([, found]) => found.replaceAll("&amp;", "&"));
    for (const trade of ["", "waiting", "done"]) {
      for (const claim of ["", "waiting", "done"]) {
        for (const swap of ["", "done"]) {
          for (const card of ["", "none", "trade", "claim"]) {
            const state = { trade, claim, swap, card };
            const shown = (name: string) =>
              conditions(pictures[name]).filter((found) => matchesDemoCondition(state, found));
            expect(shown("staff")).toHaveLength(1);
            expect(shown("mgr")).toHaveLength(card === "none" ? 1 : 2);
          }
        }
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
