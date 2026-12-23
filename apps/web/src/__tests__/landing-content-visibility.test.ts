import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const landingPage = readFileSync(resolve(process.cwd(), "src/app/page.tsx"), "utf-8");

describe("landing content visibility", () => {
  it("does not make marketing sections depend on scroll-observer delivery", () => {
    expect(landingPage).not.toContain("IntersectionObserver");
    expect(landingPage).not.toContain('"opacity-0 translate-y-8"');
    // Sections render their content outright; only the Schedule Builder's later
    // stages, which nobody sees before pressing a button, load on approach.
    expect(landingPage).toContain('className="landing-section landing-inner"');
    expect(landingPage).not.toContain('"use client"');
  });
});
