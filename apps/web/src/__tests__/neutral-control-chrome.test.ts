import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "fs";
import { relative, resolve } from "path";

import { buttonVariants } from "@/components/ui/button";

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

// The authored stylesheet is split by who loads it (globals.css for every
// route, app-ui.css only inside the app), so the contract reads both.
const globalsCss =
  readFileSync(resolveWebSource("app/globals.css"), "utf-8") +
  readFileSync(resolveWebSource("app/app-ui.css"), "utf-8");
const settingsShell = readFileSync(
  resolveWebSource("components/settings/SettingsShell.tsx"),
  "utf-8",
);
const gridmasterPortal = readFileSync(
  resolveWebSource("components/gridmaster/GridmasterPortal.tsx"),
  "utf-8",
);
const staffView = readFileSync(resolveWebSource("components/StaffView.tsx"), "utf-8");
const membersSection = readFileSync(
  resolveWebSource("components/staff/MembersSection.tsx"),
  "utf-8",
);
const jobsSettings = readFileSync(resolveWebSource("components/settings/Jobs.tsx"), "utf-8");
const toolbar = readFileSync(resolveWebSource("components/Toolbar.tsx"), "utf-8");
const printOptionsModal = readFileSync(
  resolveWebSource("components/PrintOptionsModal.tsx"),
  "utf-8",
);
const repeatForm = readFileSync(resolveWebSource("components/RepeatForm.tsx"), "utf-8");
const shiftPicker = readFileSync(resolveWebSource("components/ShiftPicker.tsx"), "utf-8");
const cardPrimitive = readFileSync(resolveWebSource("components/ui/card.tsx"), "utf-8");
const inputPrimitive = readFileSync(resolveWebSource("components/ui/input.tsx"), "utf-8");
const sidebarPrimitive = readFileSync(resolveWebSource("components/ui/sidebar.tsx"), "utf-8");
const tooltipPrimitive = readFileSync(resolveWebSource("components/ui/tooltip.tsx"), "utf-8");
const skeletonPrimitive = readFileSync(resolveWebSource("components/ui/skeleton.tsx"), "utf-8");
const appToaster = readFileSync(resolveWebSource("components/AppToaster.tsx"), "utf-8");
const customSelect = readFileSync(resolveWebSource("components/CustomSelect.tsx"), "utf-8");
const repoRoot = resolveRepoRoot();

function collectSourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") return [];
      return collectSourceFiles(fullPath);
    }
    if (!/\.(ts|tsx|css)$/.test(entry.name)) return [];
    return [fullPath];
  });
}

describe("shared chrome theming", () => {
  it("uses brand blue for the default button variant", () => {
    expect(buttonVariants({ variant: "default" })).toContain("bg-[var(--dg-color-brand)]");
    expect(buttonVariants({ variant: "default" })).toContain(
      "hover:bg-[var(--dg-color-brand-hover)]",
    );
    expect(buttonVariants({ variant: "default" })).toContain("sm:h-[var(--dg-btn-h)]");
  });

  it("exposes an explicit blue brand button variant", () => {
    expect(buttonVariants({ variant: "brand" })).toContain("bg-[var(--dg-color-brand)]");
  });

  it("defines the neutral control token ramp in the global stylesheet", () => {
    expect(globalsCss).toContain("--color-control-primary: var(--dg-color-control-primary);");
    expect(globalsCss).toContain("--color-control-active-bg: var(--dg-color-control-active-bg);");
    expect(globalsCss).toContain(
      "--color-control-active-border: var(--dg-color-control-active-border);",
    );
    expect(globalsCss).toContain("--dg-btn-radius: 6px;");
    expect(globalsCss).toContain("--dg-btn-h: 38px;");
    expect(globalsCss).toContain("--dg-toolbar-h: 38px;");
    expect(globalsCss).toContain("--dg-radius-sm: 6px;");
    expect(globalsCss).toContain("--dg-radius-md: 8px;");
    expect(globalsCss).toContain("--dg-radius-lg: 10px;");
    expect(globalsCss).toContain("--dg-radius-xl: 12px;");
    expect(globalsCss).toContain("--dg-tab-shell-radius: var(--dg-radius-md);");
    expect(globalsCss).toContain("--dg-tab-shell-pad: 3px;");
    expect(globalsCss).toContain(
      "--dg-tab-inner-radius: calc(var(--dg-tab-shell-radius) - var(--dg-tab-shell-pad));",
    );
    expect(globalsCss).toContain(".dg-btn-warning-filled");
  });

  it("keeps every native button label to one line", () => {
    expect(globalsCss).toMatch(/button\s*\{\s*white-space: nowrap;\s*\}/);
    expect(buttonVariants({ variant: "default" })).toContain("whitespace-nowrap");
  });

  it("maps compact and filled button variants to the shared button tokens", () => {
    expect(buttonVariants({ size: "sm" })).toContain("sm:h-[var(--dg-btn-h-sm)]");
    expect(buttonVariants({ size: "sm" })).toContain("px-[var(--dg-btn-px-sm)]");
    expect(buttonVariants({ variant: "warningFilled" })).toContain("bg-[var(--dg-color-warning)]");
    expect(buttonVariants({ variant: "dangerFilled" })).toContain(
      "bg-[var(--dg-color-danger-solid)]",
    );
  });

  it("keeps secondary actions distinct from neutral footers and visibly interactive", () => {
    const secondary = buttonVariants({ variant: "secondary" });

    expect(secondary).toContain("bg-[var(--dg-color-surface)]");
    expect(secondary).toContain("border-[var(--dg-color-control-active-border)]");
    expect(secondary).toContain("hover:bg-[var(--dg-color-surface-hover)]");
    expect(secondary).toContain("active:bg-[var(--dg-color-control-active-border)]");
    expect(globalsCss).toMatch(
      /\.dg-btn-secondary\s*\{[\s\S]*background: var\(--dg-color-surface\);[\s\S]*border: 1px solid var\(--dg-color-control-active-border\);[\s\S]*\}/,
    );
    expect(globalsCss).toMatch(
      /\.dg-btn-secondary:hover(?::not\(:where\(\[aria-disabled="true"\]\)\))?\s*\{[\s\S]*background: var\(--dg-color-surface-hover\);[\s\S]*\}/,
    );
  });

  it("moves only the fill on hover, never the border, for bordered buttons", () => {
    // A border that darkens under the cursor reads as the button resizing.
    // Hover changes the fill; the border is structure, so it holds still.
    expect(buttonVariants({ variant: "secondary" })).not.toContain("hover:border-");
    expect(buttonVariants({ variant: "outline" })).not.toContain("hover:border-");
    for (const rule of ["dg-btn-secondary", "dg-btn-dashed"]) {
      const hoverBlock = globalsCss.match(new RegExp(`\\.${rule}:hover\\s*\\{[^}]*\\}`))?.[0] ?? "";
      expect(hoverBlock).not.toContain("border-color");
    }
  });

  it("uses the shared toolbar height and radius for tabs and toolbar controls", () => {
    expect(globalsCss).toMatch(
      /\.dg-span-tabs\s*\{[\s\S]*height: var\(--dg-toolbar-h\);[\s\S]*border-radius: var\(--dg-tab-shell-radius\);[\s\S]*\}/,
    );
    expect(globalsCss).toMatch(
      /\.dg-span-tab\s*\{[\s\S]*border-radius: var\(--dg-tab-inner-radius\);[\s\S]*\}/,
    );
    expect(globalsCss).toMatch(
      /\.dg-segment-btn\s*\{[^}]*border-radius: var\(--dg-tab-inner-radius\);[^}]*\}/,
    );
    expect(globalsCss).toMatch(
      /\.dg-nav-tab\s*\{[\s\S]*min-height: var\(--dg-toolbar-h\);[\s\S]*border-radius: var\(--dg-btn-radius\);[\s\S]*\}/,
    );
    expect(globalsCss).toMatch(/\.dg-scroll-inner\s*\{[\s\S]*height: 100%;[\s\S]*\}/);
  });

  it("draws a chosen segment raised on a gray track, never in brand blue", () => {
    for (const selector of ["\\.dg-span-tab\\.active", "\\.dg-segment-btn\\.active"]) {
      const block = globalsCss.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
      expect(block).toContain("background: var(--dg-segment-thumb);");
      expect(block).toContain("box-shadow: var(--dg-segment-thumb-shadow);");
      expect(block).not.toContain("--dg-color-brand");
    }
    expect(globalsCss).toMatch(/\.dg-span-tabs\s*\{[^}]*background: var\(--dg-segment-track\);/);
    expect(globalsCss).toMatch(/\.dg-segment\s*\{[^}]*background: var\(--dg-segment-track\);/);
    expect(globalsCss).toMatch(/\.dark\s*\{[^}]*--dg-segment-thumb: #2c2c31;/);
  });

  it("marks the chosen section tab with a bold label over a 3px brand bar only", () => {
    const active = globalsCss.match(/\.dg-underline-tab\.active\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(active).toContain("color: var(--dg-color-text-primary);");
    expect(active).not.toContain("background");
    expect(globalsCss).toMatch(/\.dg-underline-tab::after\s*\{[^}]*height: 3px;/);
    expect(globalsCss).toMatch(
      /\.dg-underline-tab\.active::after\s*\{[^}]*background: var\(--dg-color-brand\);/,
    );
    expect(globalsCss).toMatch(
      /\.dg-underline-tab\.active \.dg-underline-tab-label\s*\{[^}]*font-weight: 700;/,
    );
  });

  it("maps shared surface primitives onto the radius tokens", () => {
    expect(cardPrimitive).toContain("rounded-[var(--dg-radius-md)]");
    expect(inputPrimitive).toContain("rounded-[var(--dg-btn-radius)]");
    expect(sidebarPrimitive).toContain("rounded-[var(--dg-radius-lg)]");
    expect(tooltipPrimitive).toContain("rounded-[var(--tooltip-border-radius)]");
    expect(skeletonPrimitive).toContain("rounded-[var(--dg-radius-sm)]");
    expect(appToaster).toContain("rounded-[var(--dg-radius-2xl)]");
  });

  it("fills editable fields one step off the card behind them", () => {
    expect(globalsCss).toMatch(/\.dark\s*\{[^}]*--dg-color-field: #0a0a0b;/);
    expect(globalsCss).toMatch(
      /\.dg-field-raised\s*\{\s*--dg-color-field: var\(--dg-color-surface\);\s*\}/,
    );
    for (const selector of ["dg-input", "dg-number-field", "dg-auth-input"]) {
      expect(globalsCss).toMatch(
        new RegExp(`\\.${selector}\\s*\\{[^}]*background: var\\(--dg-color-field\\);`),
      );
    }
    expect(globalsCss).toMatch(/\.dg-input\[readonly\]\s*\{\s*background: transparent;\s*\}/);
    expect(customSelect).toContain('disabled ? "transparent" : "var(--dg-color-field)"');
    expect(inputPrimitive).toContain("bg-[var(--dg-color-field)]");
    expect(toolbar.match(/className="dg-toolbar-type dg-field-raised"/g)).toHaveLength(2);
  });

  it("routes current inset tab consumers through the shared shell classes", () => {
    for (const source of [printOptionsModal, repeatForm, shiftPicker, membersSection, toolbar]) {
      expect(source).toContain("dg-span-tabs");
      expect(source).toContain("dg-span-tab");
    }
  });

  it("uses the neutral highlight token for shared active navigation chrome", () => {
    const activeNavTab = globalsCss.match(/\.dg-nav-tab\.active\s*\{([\s\S]*?)\}/)?.[1] ?? "";

    // Gray background + near-black text, not brand blue — see `navActiveBg`
    // in @dubgrid/design-tokens.
    expect(activeNavTab).toContain("background: var(--dg-color-nav-active-bg);");
    expect(activeNavTab).toContain("color: var(--dg-color-text-primary);");
    // Highlighting is background + color only — the active tab has no border.
    expect(activeNavTab).not.toMatch(/border/);
  });

  it("uses the navbar-link highlight recipe for app sidebars", () => {
    // SettingsPage delegates its sidebar chrome to SettingsShell, so the
    // highlight recipe lives on the shell now.
    for (const source of [settingsShell, staffView]) {
      expect(source).toContain("data-[active=true]:bg-[var(--dg-color-nav-active-bg)]");
      expect(source).toContain("data-[active=true]:text-[var(--dg-type-attention-primary-color)]");
      // No border/ring on the active item, matching the navbar tabs.
      expect(source).not.toMatch(/data-\[active=true\]:ring-/);
      // Active sidebar chrome is fully neutral: the icon wrapper follows the
      // label rather than being tinted brand blue.
      expect(source).not.toMatch(/text-\[var\(--dg-color-brand\)\]/);
    }
    // The Gridmaster menu is a plain list of buttons, in the same colors.
    expect(gridmasterPortal).toContain(
      "bg-[var(--dg-color-nav-active-bg)] text-[var(--dg-type-attention-primary-color)]",
    );
    expect(gridmasterPortal).not.toMatch(/text-\[var\(--dg-color-brand\)\]/);
  });

  it("keeps the sidebar menu button's active state borderless", () => {
    // focus-visible:ring-2 must stay — that is the keyboard focus indicator,
    // not the active highlight.
    expect(sidebarPrimitive).not.toMatch(/data-active:ring-/);
    expect(sidebarPrimitive).toContain("focus-visible:ring-2");
    expect(sidebarPrimitive).toContain("data-active:font-semibold");
    expect(sidebarPrimitive).not.toContain("data-active:before:scale-y-100");
    expect(sidebarPrimitive).toContain('"aria-current": isActive && rendersAsLink');
    expect(sidebarPrimitive).toContain('"aria-pressed": isActive && !rendersAsLink');
  });

  it("keeps audited primary buttons and selectors on theme blue", () => {
    expect(jobsSettings).toContain('className="dg-btn dg-btn-primary dg-btn-sm"');
    expect(jobsSettings).toContain('className="dg-btn dg-btn-secondary dg-btn-sm"');
    // The open-state tint moved out of inline styles into .dg-btn-toggled, so
    // that an inline background stops outranking the button's own :hover.
    expect(toolbar).toContain('toolsOpen ? " dg-btn-toggled" : ""');
    expect(globalsCss).toMatch(
      /\.dg-btn-toggled\s*\{[\s\S]*background: var\(--dg-color-brand-bg\);[\s\S]*color: var\(--dg-color-brand\);[\s\S]*\}/,
    );
    expect(globalsCss).toMatch(
      /\.dg-btn-toggled:hover(?::not\(:where\(\[aria-disabled="true"\]\)\))?\s*\{[\s\S]*background:/,
    );
    expect(globalsCss).toMatch(
      /\.dg-checkbox:checked\s*\{[\s\S]*background: var\(--dg-color-brand\);[\s\S]*border-color: var\(--dg-color-brand\);[\s\S]*\}/,
    );
  });

  it("preserves primary action contrast inside toolbars", () => {
    const toolbarControlRule =
      globalsCss.match(
        /\.dg-toolbar-type \.dg-btn,\s*\.dg-toolbar-type \.dg-input\s*\{([\s\S]*?)\}/,
      )?.[1] ?? "";

    expect(toolbarControlRule).not.toContain("color:");
    expect(globalsCss).toMatch(/\.dg-toolbar-type \.dg-input\s*\{[\s\S]*color: inherit;[\s\S]*\}/);
    expect(membersSection).not.toContain("+ Add");
  });

  it("limits neutral control tokens to shared controls, structural rows, and drag chrome", () => {
    const allowedFiles = [
      "apps/web/src/app/globals.css",
      // The landing page's pictures of the shared button press as the button does.
      "apps/web/src/app/landing.css",
      "apps/web/src/components/staff/MembersSection.tsx",
      "apps/web/src/components/staff/StaffContextBar.tsx",
      "apps/web/src/components/staff/StaffTableRow.tsx",
      "apps/web/src/components/ui/button.tsx",
    ].sort();

    const matchingFiles = [
      ...collectSourceFiles(resolveWebSource("app")),
      ...collectSourceFiles(resolveWebSource("components")),
    ]
      .filter((file) =>
        /var\(--dg-color-control-primary\)|var\(--dg-color-control-active/.test(
          readFileSync(file, "utf-8"),
        ),
      )
      .map((file) => relative(repoRoot, file))
      .sort();

    expect(matchingFiles).toEqual(allowedFiles);
  });
});
