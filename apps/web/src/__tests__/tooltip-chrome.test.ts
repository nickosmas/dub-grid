import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";

function resolveRepoRoot(): string {
  const cwd = process.cwd();

  if (existsSync(resolve(cwd, "apps/web/src"))) {
    return cwd;
  }

  return resolve(cwd, "../..");
}

function resolveWebSource(path: string): string {
  return resolve(resolveRepoRoot(), "apps/web/src", path);
}

const tooltipPrimitive = readFileSync(resolveWebSource("components/ui/tooltip.tsx"), "utf-8");
const globalsCss =
  readFileSync(resolveWebSource("app/globals.css"), "utf-8") +
  readFileSync(resolveWebSource("app/app-ui.css"), "utf-8");
const chartTooltipStyles = readFileSync(
  resolveWebSource("components/dashboard/chartTooltipStyles.ts"),
  "utf-8",
);

describe("tooltip chrome", () => {
  it("draws shared hover tooltips with the hover card surface", () => {
    expect(tooltipPrimitive).toContain("@base-ui/react/tooltip");
    expect(tooltipPrimitive).toContain("delay={delay}");
    expect(tooltipPrimitive).toContain("useCardSurface");
    expect(tooltipPrimitive).toContain("CARD_SURFACE_STYLE");
    expect(tooltipPrimitive).toContain("render={renderArrow}");
    expect(tooltipPrimitive).toContain("text-[var(--dg-color-text-primary)]");
    expect(tooltipPrimitive).toContain("z-[11000]");
    expect(tooltipPrimitive).not.toContain("rotate-45");
    expect(globalsCss).toMatch(
      /--card-shadow-filter: drop-shadow\(0 0 9px rgba\(0, 0, 0, 0\.14\)\)\s+drop-shadow\(0 0 18px rgba\(0, 0, 0, 0\.1\)\);/,
    );
  });

  it("reuses the elevated white hover treatment for chart tooltips", () => {
    expect(chartTooltipStyles).toContain('backgroundColor: "var(--dg-color-surface)"');
    expect(chartTooltipStyles).toContain('boxShadow: "var(--tooltip-shadow)"');
    expect(chartTooltipStyles).toContain("zIndex: 11000");
    expect(chartTooltipStyles).not.toContain('border: "1px solid var(--dg-color-border-light)"');
  });
});
