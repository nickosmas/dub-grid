// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BACKDROP_FILES, GROUND } from "../../../scripts/generate-team-backdrops";
import { TEAM_BACKDROPS } from "./team-backdrop";

const web = resolve(__dirname, "../../..");
const css = readFileSync(resolve(web, "src/app/app-ui.css"), "utf8");

describe("the team's background files", () => {
  it("are what their drawings produce (npm run team:backdrops)", () => {
    for (const { name, draw } of BACKDROP_FILES)
      expect(readFileSync(resolve(web, "public/team-sign-in", name), "utf8") === draw(), name).toBe(
        true,
      );
  });

  it("are all used, each on its own ground", () => {
    for (const { name } of BACKDROP_FILES) expect(css).toContain(`url("/team-sign-in/${name}")`);
    for (const kind of TEAM_BACKDROPS) {
      const grounds = [
        ...css.matchAll(
          new RegExp(`data-backdrop="${kind}"\\] \\{\\s+--dg-team-ground: (#\\w+)`, "g"),
        ),
      ];
      expect(grounds.map((match) => match[1])).toEqual([GROUND[kind].light, GROUND[kind].dark]);
    }
  });
});
