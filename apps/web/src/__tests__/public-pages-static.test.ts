import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(resolve(process.cwd(), "src", file), "utf-8");

describe("public pages stay static and visible in the first frame", () => {
  it("keeps what must render per request out of the 404 every page carries", () => {
    expect(read("app/not-found.tsx")).not.toMatch(/connection|cookies\(|headers\(/);
    expect(read("app/global-not-found.tsx")).toContain("await connection()");
    expect(read("../next.config.ts")).toContain("globalNotFound: true");
  });

  it("puts no loading boundary over them, which would send the page hidden", () => {
    expect(existsSync(resolve(process.cwd(), "src/app/loading.tsx"))).toBe(false);
  });

  it("sends each landing picture once, in the HTML and not again as a prop", () => {
    const page = read("app/page.tsx");
    expect(page).not.toContain("pictures.json");
    expect(page).not.toMatch(/html=\{/);
  });

  it("gives the footer its year, so no visitor's clock disagrees with the HTML", () => {
    expect(read("components/landing/LandingFooter.tsx")).not.toContain("new Date(");
  });
});
