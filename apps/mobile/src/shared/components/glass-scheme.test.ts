// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../..");

const glassViews = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx") && !file.endsWith(".test.tsx"))
  .flatMap((file) =>
    [...readFileSync(join(SRC, file), "utf8").matchAll(/<GlassView\b[^]*?\n?\s*>/g)].map(
      ([tag]) => ({ file, tag }),
    ),
  );

describe("Liquid Glass", () => {
  // "auto" follows the phone, so a dark app on a light phone drew pale glass.
  it("names the app's own theme wherever it is drawn", () => {
    expect(glassViews.length).toBeGreaterThan(5);
    const unnamed = glassViews.filter(
      ({ tag }) => !tag.includes("colorScheme=") || /colorScheme=[^\n]*auto/.test(tag),
    );
    expect(unnamed.map(({ file }) => file)).toEqual([]);
  });
});
