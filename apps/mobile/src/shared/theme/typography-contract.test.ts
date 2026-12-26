import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function resolveMobileRoot(): string {
  const cwd = process.cwd();
  return existsSync(path.resolve(cwd, "apps/mobile"))
    ? path.resolve(cwd, "apps/mobile")
    : path.resolve(cwd);
}

function listProductionFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "test" || entry.name === "__tests__") return [];
      return listProductionFiles(entryPath);
    }
    return /\.(?:ts|tsx)$/.test(entry.name) && !/\.(?:test|spec)\.(?:ts|tsx)$/.test(entry.name)
      ? [entryPath]
      : [];
  });
}

const mobileRoot = resolveMobileRoot();
const productionFiles = ["app", "src"].flatMap((directory) =>
  listProductionFiles(path.resolve(mobileRoot, directory)),
);

function relative(filePath: string): string {
  return path.relative(mobileRoot, filePath).replaceAll(path.sep, "/");
}

describe("mobile typography contract", () => {
  it("bounds DM Sans to startup loading and the wordmark", () => {
    const allowed = new Set(["app/_layout.tsx", "src/shared/components/DubGridWordmark.tsx"]);
    const violations = productionFiles
      .filter((filePath) => /DMSans_|DM Sans/.test(readFileSync(filePath, "utf8")))
      .map(relative)
      .filter((filePath) => !allowed.has(filePath));

    expect(violations).toEqual([]);
  });

  it("routes editable product fields through the load-safe Inter helper", () => {
    for (const [filePath, ink] of [
      ["src/features/auth/components/AuthField.tsx", "textMuted"],
      ["src/features/profile/components/ProfilePrimitives.tsx", "textSubtle"],
    ] as const) {
      expect(readFileSync(path.resolve(mobileRoot, filePath), "utf8"), filePath).toContain(
        "mobileInputText",
      );
    }
  });

  it("draws every field through the shared TextInput, which limits its text size", () => {
    const shared = "src/shared/components/TextInput.tsx";
    const violations = productionFiles
      .filter((filePath) => /<TextInput[\s/]/.test(readFileSync(filePath, "utf8")))
      .filter((filePath) => !/components\/TextInput"/.test(readFileSync(filePath, "utf8")))
      .map(relative)
      .filter((filePath) => filePath !== shared);

    expect(violations).toEqual([]);
  });

  // One placeholder ink and one caret across every field. Sign-in used a
  // lighter placeholder (2.6:1 on white) than the rest of the app. Its fields
  // sit on the day's halo, so theirs is a step darker (home-wash.test.ts).
  it("gives every shared field the readable placeholder and the brand caret", () => {
    for (const [filePath, ink] of [
      ["src/features/auth/components/AuthField.tsx", "textMuted"],
      ["src/features/profile/components/ProfilePrimitives.tsx", "textSubtle"],
    ] as const) {
      const source = readFileSync(path.resolve(mobileRoot, filePath), "utf8");
      const inputs = source.match(/<TextInput\b/g)?.length ?? 0;
      expect(source.split(`placeholderTextColor={mobileColors.${ink}}`).length - 1, filePath).toBe(
        inputs,
      );
      expect(source.match(/selectionColor=\{mobileColors\.brand\}/g)?.length, filePath).toBe(
        inputs,
      );
    }
  });

  it("uses one cross-platform autofill hint per field", () => {
    const violations = productionFiles
      .filter((filePath) => /textContentType=/.test(readFileSync(filePath, "utf8")))
      .map(relative);

    expect(violations).toEqual([]);
  });

  it("lets the credentials field focus after mounting with stable native metrics", () => {
    const loginSource = readFileSync(
      path.resolve(mobileRoot, "src/features/auth/screens/LoginScreen.tsx"),
      "utf8",
    );

    // Each stage mounts fresh and focuses a frame later, never in the tick that
    // changes the stage, and never through autoFocus, which hides its Done bar.
    expect(loginSource).toMatch(/key="credentials"/);
    expect(loginSource).toMatch(/requestAnimationFrame\(\(\) => field\.current\?\.focus\(\)\)/);
    expect(loginSource).not.toMatch(/setStage\([^)]*\);\s*[^;]*\.focus\(\)/);
    expect(loginSource).not.toMatch(/^\s*autoFocus\b/m);
  });

  it("keeps direct product families behind shared Inter aliases", () => {
    const violations = productionFiles.flatMap((filePath) => {
      const source = readFileSync(filePath, "utf8");
      return /fontFamily:\s*["']DMSans_/.test(source) ? [relative(filePath)] : [];
    });

    expect(violations).toEqual([]);
  });

  // Numbers read in Inter's own proportional figures; tabular ones were
  // dropped from the app (owner, 2026-11-02).
  it("never switches numbers to tabular figures", () => {
    const violations = productionFiles
      .filter((filePath) => readFileSync(filePath, "utf8").includes("tabular-nums"))
      .map(relative);
    expect(violations).toEqual([]);
  });

  // The brand blue is a fill: as words it falls short of AA in the dark theme,
  // where `brandText` is the readable step. A style built on a text token is
  // words, so icons and fills never match.
  it("writes blue words in brandText, never the brand fill", () => {
    const textStyle = /\{[^{}]*\.\.\.mobileText(?:Weighted)?\b[^{}]*\}/g;
    const violations = productionFiles
      .filter((filePath) =>
        (readFileSync(filePath, "utf8").match(textStyle) ?? []).some((style) =>
          /\bcolor: \w+\.brand,/.test(style),
        ),
      )
      .map(relative);

    expect(violations).toEqual([]);
  });
});
