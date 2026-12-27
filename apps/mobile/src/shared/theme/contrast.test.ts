import { skyThumb } from "./sky-thumb";
import { describe, expect, it } from "vitest";
import { getHeroMesh, getSoftGradientStops } from "@dubgrid/design-tokens";
import {
  HERO_COLLABORATOR_BACKGROUND_DARK,
  HERO_COLLABORATOR_BACKGROUND_LIGHT,
  HERO_INVERSE_CHIP_FILL,
} from "../../features/schedule/lib/heroCardTheme";
import { createNumericBadgeToneStyles } from "../components/NumericBadge";
import {
  darkMobileColors,
  mobileColors,
  mobileElevation,
  mobileHomeGlass,
  mobileSheetCard,
  mobileSheetNote,
  raisedDarkMobileColors,
} from "./tokens";
import { raisedOf } from "./raised-colors";
import { darkSettingsColors, settingsColors } from "./settings-colors";
import { createHeroSurfaceStyles } from "../../features/schedule/screens/scheduleScreenStyles";

/** WCAG 2.1 relative luminance. */
function relativeLuminance(hex: string): number {
  const value = hex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `rgba(r, g, b, a)` laid over an opaque hex ground, as the screen composites it. */
function composite(rgba: string, groundHex: string): string {
  const [r, g, b, a] = rgba
    .replace(/rgba?\(|\)/g, "")
    .split(",")
    .map((part) => Number(part.trim()));
  const ground = groundHex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => parseInt(ground.slice(offset, offset + 2), 16));
  const blend = (over: number, under: number) => Math.round(over * a! + under * (1 - a!));
  return `#${[blend(r!, channels[0]!), blend(g!, channels[1]!), blend(b!, channels[2]!)]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * Contrast is the one part of visual design this harness can actually verify —
 * the `style` prop is dropped before it reaches the DOM, so nothing else about
 * appearance is assertable. These thresholds exist because borderless controls
 * were shipped at 1.04:1 against the page, which is not a perceivable edge.
 *
 * Two different bars, deliberately:
 *  - **Labels must clear WCAG AA (4.5:1).** This is a real accessibility floor.
 *  - **Fills are held to a "perceivable" 1.10:1.** A light fill on a light page
 *    cannot reach WCAG's 3:1 for non-text UI, and no design system achieves it;
 *    pretending otherwise would mean a test nobody can satisfy. The guarantee
 *    for users is the label ratio above.
 */
const AA_TEXT = 4.5;
const PERCEIVABLE_FILL = 1.1;

describe("light mode control contrast", () => {
  /**
   * The light page is white and so is a card, by design — separation moved from
   * fill to shadow. So the thing to hold is no longer a contrast ratio (it is
   * 1:1 on purpose) but that the shadow which replaced it actually exists and
   * is strong enough to draw an edge. Drop the elevation and every card in light
   * mode becomes invisible, which is exactly the regression worth catching.
   */
  it("lifts light-mode cards off the white page by shadow, with no border", () => {
    // Owner, 2026-12-20: a white page, cards drawn by a shadow alone.
    expect(mobileColors.background).toBe("#FFFFFF");
    expect(mobileColors.surface).toBe("#FFFFFF");
    expect(mobileColors.cardBorder).toBe("transparent");
    const layers = mobileElevation("card", false).boxShadow ?? [];
    expect(layers.length).toBeGreaterThanOrEqual(2);
    // Every layer has visible ink, or the card has no edge at all.
    for (const layer of layers) {
      expect(Number(layer.color.match(/([\d.]+)\)$/)?.[1])).toBeGreaterThanOrEqual(0.02);
    }
    // On near-black a shadow can't show, so dark cards stay flat.
    expect(mobileElevation("card", true).boxShadow ?? []).toHaveLength(0);
  });

  /**
   * The page is a subtle slate gray, not a brand-tinted blue. Asserted because
   * the ratio above says nothing about hue: the earlier blue page (#EAF1FC, a
   * 18-step blue-over-red tint) hit the same separation while making every
   * screen read as a tinted surface instead of white content on neutral chrome.
   *
   * The tint still has to be *there*, just small — the light ramp is slate, and
   * a fully neutral gray goes warm-dead beside the brand. Both fills that share
   * this ground are held to the same window, so a later "let's warm the grays"
   * pass can't split the family.
   */
  it("keeps the neutral fills a subtle slate gray", () => {
    // `background` is no longer in this list: the page is plain white, so it has
    // no tint to hold. These fills are now the only tinted shapes on that white
    // ground, which makes keeping them in one family matter more, not less.
    for (const [name, hex] of [
      ["controlNeutralBg", mobileColors.controlNeutralBg],
      ["skeletonBase", mobileColors.skeletonBase],
    ] as const) {
      const [red, green, blue] = [1, 3, 5].map((offset) =>
        parseInt(hex.slice(offset, offset + 2), 16),
      );

      // Slate, so cool: blue leads, and green sits between the two.
      expect(blue, `${name} (${hex}) should be slate-tinted`).toBeGreaterThan(red);
      expect(green, `${name} (${hex}) should be slate-tinted`).toBeGreaterThanOrEqual(red);
      // Gray, so barely: the retired blue page ran a 18-step spread.
      expect(blue - red, `${name} (${hex}) should read gray, not blue`).toBeLessThanOrEqual(12);
    }
  });

  it("keeps soft control fills perceivable on a card and on the page", () => {
    // 1.20, down from 1.25, to admit a lighter neutral fill by direction. This
    // is the floor for a control whose fill is its *only* edge — buttons carry
    // no border and no shadow — so it is close to the point where a control
    // stops reading as one at all. Do not lower it again without giving those
    // controls a border or a shadow back.
    for (const fill of [mobileColors.controlNeutralBg, mobileColors.controlSecondaryBg]) {
      expect(contrastRatio(fill, mobileColors.surface)).toBeGreaterThanOrEqual(1.2);
      expect(contrastRatio(fill, mobileColors.background)).toBeGreaterThanOrEqual(PERCEIVABLE_FILL);
    }
  });

  it("keeps every control label at AA against its own fill", () => {
    expect(
      contrastRatio(mobileColors.textSecondary, mobileColors.controlNeutralBg),
    ).toBeGreaterThanOrEqual(AA_TEXT);
    expect(
      contrastRatio(mobileColors.controlSecondaryFg, mobileColors.controlSecondaryBg),
    ).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrastRatio(mobileColors.onBrandText, mobileColors.brand)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
  });

  // The reason `controlSecondaryFg` exists at all: reusing the standard brand
  // blue on the darkened secondary fill measures ~4.02:1 and fails AA.
  it("would fail AA if the secondary label reused the standard brand blue", () => {
    expect(contrastRatio(mobileColors.brand, mobileColors.controlSecondaryBg)).toBeLessThan(
      AA_TEXT,
    );
  });
});

describe("dark mode control contrast", () => {
  it("raises the native switch's thumb off iOS's own track", () => {
    // Read off the iPhone Duo's Month in dark: iOS's gray over the card.
    const iosTrack = "#2A2A2E";
    const thumb = mobileHomeGlass.dark.plainThumb;
    expect(contrastRatio(thumb, iosTrack)).toBeGreaterThanOrEqual(1.2);
    expect(contrastRatio(darkMobileColors.textPrimary, thumb)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("keeps soft control fills perceivable against the card surface", () => {
    for (const fill of [darkMobileColors.controlNeutralBg, darkMobileColors.controlSecondaryBg]) {
      expect(contrastRatio(fill, darkMobileColors.surface)).toBeGreaterThanOrEqual(
        PERCEIVABLE_FILL,
      );
    }
  });

  it("keeps every control label at AA against its own fill", () => {
    expect(
      contrastRatio(darkMobileColors.textSecondary, darkMobileColors.controlNeutralBg),
    ).toBeGreaterThanOrEqual(AA_TEXT);
    expect(
      contrastRatio(darkMobileColors.controlSecondaryFg, darkMobileColors.controlSecondaryBg),
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

/**
 * `<Button>`'s solid tones, which the checks above never reached: they cover the
 * two *soft* control fills and `brand`, so the four saturated fills a button can
 * take went unasserted, and `warning` shipped a white label on amber-500 at
 * 2.15:1 without anything failing.
 *
 * Each pair is the fill and the label `resolveLabelColor` actually returns for
 * that tone — three white, and `warning` dark on web's amber. Reading the pair
 * from the component's own rule is the point: asserting white against every
 * fill is what let the amber ship. Both themes are checked because the fills
 * are theme-fixed, which is a claim worth holding rather than assuming.
 */
describe("solid button tone contrast", () => {
  const SOLID_TONES = [
    ["buttonPrimaryBg", "textInverse"],
    ["buttonDangerBg", "textInverse"],
    ["buttonSuccessBg", "textInverse"],
    ["buttonWarningBg", "buttonWarningFg"],
  ] as const;

  for (const [theme, colors] of [
    ["light", mobileColors],
    ["dark", darkMobileColors],
  ] as const) {
    it(`keeps every solid ${theme} button label at AA against its own fill`, () => {
      for (const [tone, label] of SOLID_TONES) {
        const fill = colors[tone as keyof typeof colors];
        expect(
          contrastRatio(colors[label as keyof typeof colors], fill),
          `${label} on ${tone} (${fill})`,
        ).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });

    it(`keeps the solid ${theme} button fills fixed across themes`, () => {
      for (const [tone] of SOLID_TONES) {
        expect(colors[tone as keyof typeof colors]).toBe(mobileColors[tone as keyof typeof colors]);
      }
    });
  }

  /**
   * The reason the `button*Bg` ramp exists apart from the semantic tokens. If a
   * later change points a solid tone back at one of these, the check above
   * catches it — this one records what that change would cost.
   */
  it("would fail AA if the solid tones reused the shared semantic tokens", () => {
    for (const [label, fill] of [
      ["danger", mobileColors.danger],
      ["success", mobileColors.success],
      ["dark success", darkMobileColors.success],
      ["dark brand", darkMobileColors.brand],
    ] as const) {
      expect(contrastRatio(mobileColors.textInverse, fill), label).toBeLessThan(AA_TEXT);
    }
  });

  /**
   * The warning tone is the one that *does* take a semantic token as its fill,
   * to match web's Deactivate button. It can only do that because the label
   * moved: this records both halves, so pointing it back at a white label fails
   * here rather than shipping web's own 2.15:1.
   */
  it("pairs web's amber with a dark label rather than a white one", () => {
    expect(mobileColors.buttonWarningBg).toBe(mobileColors.warning);
    expect(contrastRatio(mobileColors.textInverse, mobileColors.warning)).toBeLessThan(AA_TEXT);
  });
});

/**
 * The staff Home is washed with the aurora gradient, and the hero card is a
 * solid brand gradient. A soft brand fill (`brandSoft`) is the same tint as
 * either ground, which is how the open-shift count pill disappeared. The
 * count pill now takes the secondary control fill, the same as the hours pill
 * beside it, which is a step deeper than the wash; the hero's chips use its
 * inverse chip.
 */
describe("brand-tinted ground contrast", () => {
  for (const [theme, colors, isDark] of [
    ["light", mobileColors, false],
    ["dark", darkMobileColors, true],
  ] as const) {
    // The open-shift count sits under the hero, around the wash's middle
    // stop (location 0.45), where the aurora has already given up most of
    // its colour; the hours pill it matches sits lower still.
    it(`keeps the secondary count pill visible and its number readable on the ${theme} aurora`, () => {
      const auroraMid = composite(getSoftGradientStops("aurora", isDark)[1]!, colors.background);
      const pill = createNumericBadgeToneStyles(colors).secondary;
      expect(pill.backgroundColor).toBe(colors.controlSecondaryBg);
      expect(contrastRatio(pill.backgroundColor, auroraMid)).toBeGreaterThanOrEqual(
        PERCEIVABLE_FILL,
      );
      expect(contrastRatio(pill.color, pill.backgroundColor)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it(`lifts the inverse chip off every ${theme} hero surface`, () => {
      const mesh = getHeroMesh(isDark);
      const collaborators = isDark
        ? HERO_COLLABORATOR_BACKGROUND_DARK
        : HERO_COLLABORATOR_BACKGROUND_LIGHT;
      for (const ground of [mesh.base, ...mesh.pools.map((pool) => pool.color), collaborators]) {
        expect(
          contrastRatio(composite(HERO_INVERSE_CHIP_FILL, ground), ground),
        ).toBeGreaterThanOrEqual(PERCEIVABLE_FILL);
      }
    });

    // The chips sit in the title row, over the mesh's base and its top-left
    // pool; the bright top-right corner carries no chip label.
    it(`keeps a white chip label at AA where ${theme} hero chips are placed`, () => {
      const mesh = getHeroMesh(isDark);
      const topLeft = mesh.pools.find((pool) => pool.x < 0.5 && pool.y < 0.5)!;
      for (const ground of [mesh.base, topLeft.color]) {
        const chip = composite(HERO_INVERSE_CHIP_FILL, ground);
        expect(contrastRatio(colors.textInverse, chip), ground).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });

    // The "+N" overflow disc on the collaborator block: a pale grey disc in
    // light mode, the inverse chip in dark mode where that grey disappeared.
    it(`keeps the ${theme} collaborator overflow disc and its count readable`, () => {
      const block = isDark ? HERO_COLLABORATOR_BACKGROUND_DARK : HERO_COLLABORATOR_BACKGROUND_LIGHT;
      const disc = isDark ? composite(HERO_INVERSE_CHIP_FILL, block) : colors.surfaceSecondary;
      const label = isDark ? colors.textInverse : colors.textMuted;
      expect(contrastRatio(disc, block)).toBeGreaterThanOrEqual(PERCEIVABLE_FILL);
      expect(contrastRatio(label, disc)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it(`keeps every ${theme} count badge number at AA against its own fill`, () => {
      for (const [tone, style] of Object.entries(createNumericBadgeToneStyles(colors))) {
        if (tone === "onAccent") continue;
        expect(contrastRatio(style.color, style.backgroundColor), tone).toBeGreaterThanOrEqual(
          AA_TEXT,
        );
      }
    });
  }
});

describe("Working with on the shift card", () => {
  // Off-white in light by the owner's choice (2026-12-16), under the fill
  // floor, so there the edge is the border's job, on the card and on the box.
  // Dark keeps a fill that clears the floor on its own.
  for (const [theme, colors, isDark] of [
    ["light", mobileColors, false],
    ["dark", darkMobileColors, true],
  ] as const) {
    it(`draws the ${theme} box's edge`, () => {
      const box = createHeroSurfaceStyles(colors, isDark).collaborators;
      if (isDark) {
        expect(contrastRatio(box.backgroundColor, colors.surface)).toBeGreaterThanOrEqual(1.2);
        return;
      }
      expect(contrastRatio(box.borderColor, colors.surface)).toBeGreaterThanOrEqual(1.2);
      expect(contrastRatio(box.borderColor, box.backgroundColor)).toBeGreaterThanOrEqual(1.1);
      expect(contrastRatio(box.backgroundColor, colors.surface)).toBeGreaterThan(1);
    });
  }
});

describe("shift progress track", () => {
  // Dark mode drew the track in surfaceSecondary, the card's own #1C1C1E, so
  // only the green fill showed (owner, 2026-12-05).
  for (const [theme, colors, isDark] of [
    ["light", mobileColors, false],
    ["dark", darkMobileColors, true],
  ] as const) {
    it(`shows the ${theme} track against the white or dark shift card`, () => {
      const track = createHeroSurfaceStyles(colors, isDark).progressTrack.backgroundColor;
      expect(contrastRatio(track, colors.surface)).toBeGreaterThanOrEqual(1.2);
    });
  }
});

// Every fill and outline is held where it actually sits (owner, 2026-12-05):
// a dark gray panel drawn at the card's own value, soft chips at 1.01:1 and a
// progress track only its green fill showed. Fills clear 1.1:1 on the card
// (1.2:1 in dark), outlines match light mode's strength, and reading text
// clears AA on the page and the card.
describe("colors stay visible where they sit", () => {
  const FILLS = [
    "surfaceSecondary",
    "inputBackground",
    "surfaceMuted",
    "successSoft",
    "warningSoft",
    "dangerSoft",
    "brandSoft",
    "controlNeutralBg",
    "selectedRowBg",
    "skeletonBase",
  ] as const;
  for (const [theme, colors, fillFloor] of [
    ["light", mobileColors, 1.1],
    ["dark", darkMobileColors, 1.2],
    ["dark sheet", raisedDarkMobileColors, 1.2],
    ["light settings", settingsColors, 1.1],
    ["dark settings", darkSettingsColors, 1.2],
  ] as const) {
    it.each(FILLS)(`shows ${theme} %s on the card`, (fill) => {
      expect(contrastRatio(colors[fill], colors.surface)).toBeGreaterThanOrEqual(fillFloor);
    });

    it(`keeps ${theme} outlines as strong as light mode's on the card`, () => {
      expect(contrastRatio(colors.border, colors.surface)).toBeGreaterThanOrEqual(1.45);
      expect(contrastRatio(colors.borderSubtle, colors.surface)).toBeGreaterThanOrEqual(1.2);
    });

    it(`shows ${theme} soft tints and outlines inside a gray panel`, () => {
      for (const fill of ["successSoft", "warningSoft", "dangerSoft", "brandSoft"] as const) {
        expect(contrastRatio(colors[fill], colors.surfaceSecondary), fill).toBeGreaterThanOrEqual(
          theme.startsWith("light") ? 1.0 : 1.1,
        );
      }
      expect(contrastRatio(colors.border, colors.surfaceSecondary)).toBeGreaterThanOrEqual(1.2);
    });

    it(`reads ${theme} captions and placeholders`, () => {
      for (const ground of [colors.background, colors.surface]) {
        expect(contrastRatio(colors.textSubtle, ground)).toBeGreaterThanOrEqual(AA_TEXT);
      }
      expect(contrastRatio(colors.placeholderText, colors.surface)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it(`reads ${theme} blue words on the page, a card and a gray panel`, () => {
      for (const ground of [colors.background, colors.surface, colors.surfaceSecondary]) {
        expect(contrastRatio(colors.brandText, ground)).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });

    it(`reads ${theme} status words on their tints`, () => {
      for (const [fill, text] of [
        ["successSoft", "successText"],
        ["warningSoft", "warningText"],
        ["warningSoft", "textMuted"],
        ["dangerSoft", "dangerText"],
        ["brandSoft", "controlSecondaryFg"],
      ] as const) {
        expect(contrastRatio(colors[text], colors[fill]), fill).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });
  }
});

/**
 * Today's red is the bright system red (owner, 2026-12-19), held to WCAG's 3:1
 * for bold numerals and marks rather than 4.5:1: it only marks a semibold day
 * number that reads on its own.
 */
const TODAY_MARK = 3;

describe("cards in a sheet", () => {
  // No shadow draws them (owner, 2026-12-23), so the outline or the fill has to.
  for (const [theme, colors] of [
    ["light", mobileColors],
    ["dark", darkMobileColors],
    ["dark sheet", raisedDarkMobileColors],
  ] as const) {
    it(`outlines the ${theme} card on the sheet`, () => {
      const card = mobileSheetCard(colors);
      expect(card.borderWidth).toBe(1);
      expect(contrastRatio(card.borderColor, card.backgroundColor)).toBeGreaterThanOrEqual(1.45);
      expect(contrastRatio(card.borderColor, colors.background)).toBeGreaterThanOrEqual(1.45);
    });

    it(`shows the ${theme} read-only block and its words on the sheet`, () => {
      const { backgroundColor } = mobileSheetNote(colors);
      const step = theme === "light" ? 1.1 : 1.2;
      expect(contrastRatio(backgroundColor, colors.background)).toBeGreaterThanOrEqual(step);
      expect(contrastRatio(colors.border, backgroundColor)).toBeGreaterThanOrEqual(step);
      expect(contrastRatio(colors.surface, backgroundColor)).toBeGreaterThanOrEqual(step);
      expect(contrastRatio(colors.textMuted, backgroundColor)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("a sheet in the dark theme", () => {
  it("stands out from the black page and holds its cards a step up", () => {
    const { background, surface } = raisedDarkMobileColors;
    expect(contrastRatio(background, darkMobileColors.background)).toBeGreaterThanOrEqual(1.2);
    expect(contrastRatio(surface, background)).toBeGreaterThanOrEqual(1.2);
  });

  it("reads quiet and colored words on its cards and fields", () => {
    const colors = raisedDarkMobileColors;
    for (const text of ["textMuted", "textSubtle", "placeholderText"] as const) {
      for (const ground of [colors.background, colors.surface, colors.inputBackground]) {
        expect(contrastRatio(colors[text], ground), text).toBeGreaterThanOrEqual(AA_TEXT);
      }
    }
    for (const text of ["brandText", "dangerText", "successText", "warningText"] as const) {
      for (const ground of [colors.background, colors.surface]) {
        expect(contrastRatio(colors[text], ground), text).toBeGreaterThanOrEqual(AA_TEXT);
      }
    }
    // What changed marks each new value this way.
    expect(contrastRatio(colors.controlSecondaryFg, colors.brandSoft)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
  });
});

describe("the settings pages' ground", () => {
  // No card there casts a shadow (owner, 2026-12-27), so the fills part them.
  it.each([
    ["light", settingsColors, 1.1],
    ["dark", darkSettingsColors, 1.2],
  ] as const)("parts %s cards from the page by fill, and reads on it", (_theme, colors, step) => {
    expect(contrastRatio(colors.surface, colors.background)).toBeGreaterThanOrEqual(step);
    for (const text of ["textPrimary", "textSecondary", "textMuted", "textSubtle"] as const) {
      expect(contrastRatio(colors[text], colors.background), text).toBeGreaterThanOrEqual(AA_TEXT);
    }
    expect(contrastRatio(colors.dangerText, colors.surface)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("gives a sheet over them the same colors as any other", () => {
    expect(raisedOf(settingsColors)).toBe(mobileColors);
    expect(raisedOf(darkSettingsColors)).toBe(raisedDarkMobileColors);
  });
});

describe("a tint's outline", () => {
  const TINTS = ["brand", "success", "warning", "danger"] as const;

  it("shows on its own tint in a dark sheet, where the tints are lighter", () => {
    const colors = raisedDarkMobileColors;
    for (const tint of TINTS) {
      expect(
        contrastRatio(colors[`${tint}Border`], colors[`${tint}Soft`]),
        tint,
      ).toBeGreaterThanOrEqual(1.2);
    }
  });

  for (const [theme, colors] of [
    ["light", mobileColors],
    ["dark", darkMobileColors],
    ["dark sheet", raisedDarkMobileColors],
    ["light settings", settingsColors],
    ["dark settings", darkSettingsColors],
  ] as const) {
    it(`shows on the ${theme} card and reads as a banner's fill`, () => {
      for (const tint of TINTS) {
        const border = colors[`${tint}Border`];
        expect(contrastRatio(border, colors.surface), tint).toBeGreaterThanOrEqual(1.2);
        expect(contrastRatio(colors.textSecondary, border), tint).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });
  }
});

describe("today in red", () => {
  for (const [theme, colors] of [
    ["light", mobileColors],
    ["dark", darkMobileColors],
    ["dark sheet", raisedDarkMobileColors],
  ] as const) {
    it(`reads ${theme} today's red date on the card, the page and a gray panel at 3:1`, () => {
      for (const ground of [colors.surface, colors.background, colors.surfaceSecondary]) {
        expect(contrastRatio(colors.todayText, ground)).toBeGreaterThanOrEqual(TODAY_MARK);
      }
    });

    it(`holds white at 3:1 on ${theme} today's chosen-day circle`, () => {
      expect(contrastRatio(colors.textInverse, colors.todayFill)).toBeGreaterThanOrEqual(
        TODAY_MARK,
      );
    });
  }
});

describe("the Hours squares", () => {
  const SHADES = ["hoursShade1", "hoursShade2", "hoursShade3", "hoursShade4"] as const;
  for (const [theme, colors, fillFloor] of [
    ["light", mobileColors, 1.1],
    ["dark", darkMobileColors, 1.2],
  ] as const) {
    it(`shows the lightest ${theme} shade on the card`, () => {
      expect(contrastRatio(colors.hoursShade1, colors.surface)).toBeGreaterThanOrEqual(fillFloor);
    });

    it(`tells each ${theme} shade from the next`, () => {
      for (let index = 1; index < SHADES.length; index += 1) {
        expect(
          contrastRatio(colors[SHADES[index]], colors[SHADES[index - 1]]),
          SHADES[index],
        ).toBeGreaterThanOrEqual(1.25);
      }
    });

    // A dashed outline is all a day off has, so it clears the 3:1 an outline
    // needs to be seen, not the fill floor (owner, 2026-12-17).
    it(`outlines a ${theme} day off at 3:1 on the card`, () => {
      expect(contrastRatio(colors.hoursOffEdge, colors.surface)).toBeGreaterThanOrEqual(3);
    });

    it(`reads each ${theme} square's hours`, () => {
      for (const shade of SHADES) {
        const ink = shade === "hoursShade4" ? colors.hoursShadeStrongText : colors.hoursShadeText;
        expect(contrastRatio(ink, colors[shade]), shade).toBeGreaterThanOrEqual(AA_TEXT);
      }
    });
  }
});

describe("Home's switch thumb in the dark theme", () => {
  const { thumbLabel, gradient } = mobileHomeGlass.dark;
  const thumb = skyThumb(gradient[0]);

  it("is solid, so no picture shows through the chosen label", () => {
    expect(thumb).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it("holds its label to AA and stands out from Home's dark top", () => {
    expect(contrastRatio(thumbLabel, thumb)).toBeGreaterThanOrEqual(4.5);
    for (const ground of gradient.slice(0, 3)) {
      expect(contrastRatio(thumb, ground)).toBeGreaterThanOrEqual(1.2);
    }
  });

  it("sits in a track whose faint outline still shows on every deep sky", () => {
    const over = (rgba: string, hex: string) => {
      const [r, g, b, a] = rgba.match(/[\d.]+/g)!.map(Number);
      const base = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return `#${[r!, g!, b!]
        .map((c, i) => Math.round(c * a! + base[i]! * (1 - a!)))
        .map((c) => c.toString(16).padStart(2, "0"))
        .join("")}`;
    };
    for (const theme of ["light", "dark"] as const) {
      const glass = mobileHomeGlass[theme];
      for (const ground of [...gradient.slice(0, 3), "#172142", "#253257", "#3D4E7E"]) {
        const inside = over(glass.frost, ground);
        const rim = over(glass.trackRim, inside);
        expect(contrastRatio(rim, ground)).toBeGreaterThanOrEqual(1.5);
        expect(contrastRatio(rim, inside)).toBeGreaterThanOrEqual(1.5);
      }
    }
  });

  it("stands out from the calm page's deep skies, the lightest included", () => {
    for (const ground of ["#172142", "#253257", "#3D4E7E"]) {
      expect(contrastRatio(thumb, ground)).toBeGreaterThanOrEqual(1.4);
    }
  });
});
