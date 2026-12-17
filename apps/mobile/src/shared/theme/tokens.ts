import {
  borderColorFromText,
  colorTokens,
  darkColorTokens,
  darkShadcnTokens,
  getAvatarTypography,
  getMobileEasingCurve,
  getMobileElevation,
  getMobileElevationExtent,
  getMobileIconToneColor,
  getSoftGradientStops,
  mobileMotionTokens,
  mobileNavigationTheme,
  mobileBrandTypographyTokens,
  mobileControlTokens,
  mobileListRowTokens,
  mobileRadiusTokens,
  mobileSpacingTokens,
  mobileTypographyTokens,
  radiusTokens,
  resolveShiftPillColors,
  softGradientTokens,
  spacingTokens,
  type MobileDurationName,
  type MobileEasingCurve,
  type MobileEasingName,
  type MobileElevation,
  type MobileElevationExtent,
  type MobileElevationLevel,
  type MobileIconToneName,
  type MobileSpringConfig,
  type MobileSpringName,
  type SoftGradientKind,
} from "@dubgrid/design-tokens";
import type { TextStyle, ViewStyle } from "react-native";
import { isLoaded as isFontLoaded } from "expo-font";

/**
 * Mobile-only color overrides and additions.
 *
 * These stay here rather than in `@dubgrid/design-tokens` because that package
 * is shared with the web app, where `background`/`surface`/`surfaceSecondary`
 * feed several hundred CSS-variable call sites, the shadcn bridge and every
 * transactional email. Mobile needs different values for a touch UI; web does
 * not have to move.
 *
 * ## Why these values
 * The soft button fills are borderless by design, so they have nothing *but*
 * their fill to define them, and the shared light values are too close to a
 * white card to register.
 *
 * Honest limit: a light fill on a light page cannot reach WCAG's 3:1 for
 * non-text UI, and no design system achieves it. These land at 1.22:1 (neutral)
 * and 1.28:1 (secondary) against the white page — perceivable, but only just,
 * and the neutral one is deliberately near that line. The accessibility
 * guarantee is the *label* contrast (12.0:1 neutral, 5.2:1 secondary), not the
 * fill.
 */
/**
 * Fills for `<Button>`'s solid tones. Deliberately fixed across themes, the way
 * `warning` already was: a solid button is a
 * high-emphasis control rather than a themed surface, so it reads the same in
 * both.
 *
 * Three of them are *not* the shared `brand`/`success`/`danger` semantic
 * tokens, and must not be folded back into them. Those tint icons, banners and
 * count badges, where the colour sits next to text rather than under it and a
 * lighter, more saturated value is the right call. Under a white label the same
 * values fail WCAG AA badly: dark green-500 measures 2.28:1, red-500 3.76:1.
 * This is the same split, and the same reasoning, that gave
 * `controlSecondaryFg` its own value apart from `brand`. Each is a step down
 * its Tailwind ramp from the semantic token it shadows, so the depth moves and
 * the family does not.
 *
 * `warning` is the exception, and it is the one tone the two apps share by
 * value: see `buttonWarningBg`. `contrast.test.ts` holds every fill at 4.5:1
 * against the label it actually renders — which is white for all but that one.
 */
const BUTTON_SOLID_FILLS = {
  /**
   * blue-600. Matches light `brand`; dark's brighter #2075FF measured 4.16:1.
   * Fills `<Button tone="primary">` and the `brand` count badge.
   */
  buttonPrimaryBg: "#2563EB",
  /** red-600, one step down from the shared red-500 `danger`. */
  buttonDangerBg: "#DC2626",
  /** green-700, below the shared green-500/600 `success`. */
  buttonSuccessBg: "#15803D",
  /**
   * amber-500 — the web app's `--color-warning`, which is what
   * `.dg-btn-warning-filled` paints Deactivate with. The two apps show the same
   * action in the same orange, so this is a shared value rather than a
   * mobile-only pick.
   *
   * It got there the other way round from its neighbours. Holding a white label
   * capped the fill at orange-700 (#C2410C, 5.18:1) — the burnt, nearly brown
   * end of the range, and visibly not web's amber. Darkening the *label*
   * instead frees the fill: `buttonWarningFg` on this measures 6.97:1, better
   * than the white-on-orange-700 it replaces, so parity costs no contrast.
   */
  buttonWarningBg: "#F59E0B",
  /**
   * amber-950, the only solid-tone label that is not white.
   *
   * Web pairs its amber with white at 2.15:1, which is the one part of that
   * button not worth copying. Deep warm brown stays inside the amber family, so
   * the button still reads as one colour rather than as a black label dropped
   * on orange.
   */
  buttonWarningFg: "#451A03",
} as const;

const MOBILE_LIGHT = {
  ...BUTTON_SOLID_FILLS,
  /**
   * A picked row's fill, lighter than the web sidebar's active item so a chip,
   * a button or a divider on it still shows (owner, 2026-12-05).
   */
  selectedRowBg: "#EEF0F4",
  /**
   * The grouped page: iOS's `systemGroupedBackground`, the gray a Settings
   * list sits on, used on Android too. White cards separate from it by fill
   * alone, as native grouped lists do, so cards carry no shadow
   * (`mobileElevation("card")` is flat) and no border (owner, 2026-10-31:
   * surfaces "fully native"). Between iOS's #F2F2F7, which read too dark
   * (owner, 2026-11-20), and #F7F7FA, whose white cards barely parted from
   * it (owner, 2026-11-30); still no border or shadow.
   */
  background: "#F4F4F8",
  /**
   * A split's sidebar, beside a white content pane, as Calendar's month sits
   * on the open iPhone Duo: almost off white. iOS's #F2F2F7 and the page's
   * gray both read too gray here (owner, 2026-11-22).
   */
  sidebarBackground: "#FAFAFB",
  /**
   * Neutral control fill — the Filter button, chips, the segmented-control
   * track, and `tone="plain"`.
   *
   * Lightened from #DFE3E9 (1.288:1) to 1.219:1 against white, by direction.
   * Worth knowing what that spends: buttons carry neither a border nor a
   * shadow, so this fill is the *only* thing drawing one, and `contrast.test.ts`
   * had to drop its soft-fill floor from 1.25 to 1.20 to admit it. That floor
   * exists because borderless controls once shipped at 1.04:1, which is not a
   * perceivable edge — this now sits much nearer that line than before, and
   * anything lighter needs a border or a shadow bought back first.
   */
  controlNeutralBg: "#E3E3E8",
  /**
   * Edge for the neutral control fills above: the segmented-control track and
   * the tab strip's idle tabs.
   *
   * Its own token because neither existing border works here. `borderSubtle`
   * (#E2E8F0) and `border` are tuned against `surface` and `background`, which
   * are white; against a light-grey control fill of nearly the same value
   * `borderSubtle` measures 1.01:1 and is drawn but invisible.
   *
   * Deliberately softer than `border` (#CBD5E1, 1.22:1 here), which read as a
   * hard outline around what is meant to be a quiet control. This lands at
   * 1.12:1 on the fill: present as a hairline, not as a stroke. That is close
   * to the floor. Below about 1.06 it stops registering at all and the
   * invisible-border bug comes back.
   */
  controlNeutralBorder: "#D6DDE5",
  /** Secondary control fill. On a white card: 1.09 -> 1.28. */
  controlSecondaryBg: "#D1E2FB",
  /**
   * Secondary control label. Darkened alongside its fill: keeping the standard
   * `brand` blue on the darker fill would drop the label to 4.03:1 and fail AA.
   * This pairing measures 5.22:1.
   */
  controlSecondaryFg: "#1D4ED8",
  /**
   * Card edge. Transparent in light mode: the page is white, so a card shares
   * its fill with the ground and the shadow draws the whole edge. A stroke on
   * top of that shadow reads as an outline sticker, which is why cards carry
   * none. Dark mode keeps the hairline, where a shadow on near-black is
   * invisible and the edge is all there is.
   *
   * Transparent rather than `borderWidth: 0` so the 1px still occupies layout
   * and nothing reflows when the theme flips.
   */
  cardBorder: "transparent",
  /** A card's glow on the light page; a see-through card would show it through itself. */
  cardShadow: "rgba(15, 23, 42, 0.08)",
  /** A calendar leaf or a count's circle on a card: the card's own fill and a hairline. */
  tileFill: "#FFFFFF",
  tileBorder: colorTokens.border,
  /** The hairline round a box on a card; none over a calm picture. */
  boxBorder: colorTokens.borderSubtle,
  /** The dot beside On duty. */
  onDutyDot: "#22C55E",
  /** How far through a running shift is. */
  meterFill: "#42E878",
  /** The Working with box at a shift card's foot. */
  matesFill: "#F8F9FB",
  /**
   * Skeleton placeholder fill. Both grounds a skeleton lands on — a card and the
   * page — are now white, so this only has one ratio to satisfy rather than two:
   * 1.30:1 on white. `borderSubtle` (#E2E8F0) was the old fill and measures
   * 1.13:1 there, which barely registers as a shape.
   *
   * Deliberately not lightened to follow the page. A placeholder wants *more*
   * presence than the ground it sits on, and on a white page it is now one of
   * the few tinted shapes carrying the layout.
   */
  skeletonBase: "#DEE2E8",
  /**
   * The travelling shimmer band. White at partial alpha rather than a lighter
   * solid, so the band works over the fill above without a second token per
   * surface. Paired with the dark value below by *perceived* intensity: the
   * two used to be 0.85 and 0.07, which read as two different effects.
   */
  skeletonHighlight: "rgba(255,255,255,0.62)",
  /**
   * Sheet/modal scrim. Deeper than the shared `overlayTokens.background` it
   * replaces (0.45), so a sheet reads as taking over the screen rather than
   * floating on a lightly tinted page. The shared token's navy cast (10,20,40)
   * came from the page being blue; over a slate page it reads as a blue wash
   * over gray, so the same darkness is carried on a near-neutral slate instead.
   */
  overlay: "rgba(12, 17, 26, 0.6)",
  /**
   * Fills that show on a white card and text that reads on the gray page
   * (owner, 2026-12-05): the shared light tints sat at 1.04:1, and the
   * caption gray at 4.34:1 on the page.
   */
  surfaceSecondary: "#EEF1F5",
  inputBackground: "#EEF1F5",
  surfaceMuted: "#F1F3F6",
  successSoft: "#D1FADF",
  warningSoft: "#FEF3C7",
  dangerSoft: "#FEE2E2",
  inputBackgroundError: "#FEE2E2",
  brandSoft: "#DBEAFE",
  /**
   * The Team view's Hours squares: darker for a longer day (up to 4, 8, 10,
   * then more hours), each holding its number to AA. Matches the web's.
   */
  hoursShade1: "#E3EBFD",
  hoursShade2: "#BFD1FA",
  hoursShade3: "#8EAEF5",
  hoursShade4: "#3F6FE6",
  hoursShadeText: "#1E3A8A",
  hoursShadeStrongText: "#FFFFFF",
  textSubtle: "#5E6B80",
  placeholderText: "#6B7789",
} as const;

const MOBILE_DARK = {
  ...BUTTON_SOLID_FILLS,
  selectedRowBg: darkShadcnTokens.sidebarAccent,
  /**
   * A black page under cards that separate by fill, without a shadow or an
   * edge. The card is the web's dark card, a step darker than iOS's grouped
   * #1C1C1E, so outlines on it read as strongly as light mode's (owner,
   * 2026-12-05).
   */
  background: "#000000",
  surface: "#121214",
  /** The dark sidebar, the card's fill beside a black pane. */
  sidebarBackground: "#121214",
  controlNeutralBg: "#26262B",
  /**
   * Dark counterpart, softened alongside the light one. A dark hairline needs
   * more ratio than a light one to read at the same strength (the previous
   * pair sat at 1.22:1 light against 1.34:1 dark), so this holds that
   * relationship at the softer end: 1.20:1 against the fill.
   */
  controlNeutralBorder: "#333339",
  controlSecondaryBg: "#1B2E4E",
  /** Brighter than light mode's, to stay legible on a dark fill. */
  controlSecondaryFg: "#7FB0FF",
  /** The card's fill separates it from the black page, as a grouped list's does. */
  cardBorder: "transparent",
  cardShadow: "transparent",
  tileFill: "#121214",
  tileBorder: "#323237",
  boxBorder: "#2A2A2F",
  onDutyDot: "#22C55E",
  meterFill: "#42E878",
  matesFill: "#242426",
  /**
   * Sits between `surface` (#121214) and `borderSubtle` (#2A2A2F): light
   * enough to read as a filled shape on a card, dark enough not to glow.
   */
  skeletonBase: "#2C2C32",
  /**
   * Far lower alpha than light mode's, because a white band over a near-black
   * fill is a much larger perceptual step. Tuned so the sweep reads at the
   * same strength in both themes.
   */
  skeletonHighlight: "rgba(255,255,255,0.055)",
  /**
   * Sheet/modal scrim. Pure black, unlike the light theme's: the shared navy
   * scrim over a near-black page had nothing to darken and only pushed the
   * whole screen bluer. Black at a higher alpha darkens instead of tinting.
   */
  overlay: "rgba(0, 0, 0, 0.72)",
  /**
   * Fills and outlines that show on the card (owner, 2026-12-05). The shared
   * dark tokens drew the gray panel at the card's own value and the soft tints
   * at 1.01 to 1.07:1 against it, so a chip read as its word alone. Each now
   * clears the bar `contrast.test.ts` holds, inside a gray panel too.
   */
  surfaceSecondary: "#242426",
  inputBackground: "#242426",
  surfaceMuted: "#242426",
  border: "#323237",
  successSoft: "#173A25",
  warningSoft: "#3A2D0E",
  dangerSoft: "#4A1F1F",
  inputBackgroundError: "#4A1F1F",
  brandSoft: "#1B2E4E",
  hoursShade1: "#1B2A4A",
  hoursShade2: "#24407A",
  hoursShade3: "#2F5BB8",
  hoursShade4: "#2F6FE0",
  hoursShadeText: "#DBE6FD",
  hoursShadeStrongText: "#FFFFFF",
  placeholderText: "#8E8E96",
} as const;

/**
 * White at the few strengths that sit on a saturated fill: the hero card's
 * blue, a solid toast, a split shift on the hero. Theme-independent, since the
 * fill under them is. Before these the same roles were spelled with eleven
 * different alphas (0.72 to 0.88 for text alone), which read as noise rather
 * than as steps.
 */
/**
 * Home's glass top (owner, 2026-11-30, the "glass hero" canvas): a brand-blue
 * gradient that fades into the page, white text on it, frosted controls.
 */
export const mobileHomeGlass = {
  light: {
    gradient: ["#2D5BE3", "#4B76EC", "#A6BDF6", "#E4EBFC", "#F4F4F8"],
    gradientLocations: [0, 0.28, 0.48, 0.62, 1],
    frost: "rgba(255, 255, 255, 0.2)",
    frostEdge: "rgba(255, 255, 255, 0.38)",
    thumb: "#FFFFFF",
    thumbLabel: "#1E3A8A",
  },
  dark: {
    gradient: ["#1E3A9E", "#172C78", "#0E1636", "#08090D", "#000000"],
    gradientLocations: [0, 0.3, 0.56, 0.8, 1],
    frost: "rgba(255, 255, 255, 0.08)",
    frostEdge: "rgba(255, 255, 255, 0.16)",
    // Solid, as iOS draws a dark segmented control's thumb: a see-through one
    // let the calm Home's picture show through the chosen label.
    thumb: "#52525B",
    thumbLabel: "#FFFFFF",
  },
  /**
   * My schedule | Team over a calm picture, in the working Home's style: the
   * chosen side raised in white, the rest see-through with a thin edge (owner,
   * 2026-12-17). White frost vanishes on a pale picture, so there the track
   * takes the faint ink of the round buttons beside it.
   */
  scene: {
    thumb: "#FFFFFF",
    chosen: "#1E3A8A",
    deep: {
      frost: "rgba(255, 255, 255, 0.16)",
      edge: "rgba(255, 255, 255, 0.34)",
      idle: "#FFFFFF",
    },
    pale: { frost: "rgba(24, 33, 58, 0.1)", edge: "rgba(24, 33, 58, 0.22)", idle: "#18213A" },
  },
  /** The same track with nothing showing through it, for Reduce Transparency. */
  sceneSolid: {
    deep: { frost: "#5F6986", edge: "#8A93AE", idle: "#FFFFFF" },
    pale: { frost: "#D3D9E6", edge: "#B3BACA", idle: "#18213A" },
  },
  /** Type on Home's top, all in sentence case: today, the week's name, the greeting, the hours. */
  type: {
    date: { fontFamily: "Inter_500Medium", fontSize: 15, lineHeight: 20 },
    eyebrow: { fontFamily: "Inter_600SemiBold", fontSize: 14, lineHeight: 18 },
    /** The week's dates where it has no hours to show, beside its arrows. */
    dates: { fontFamily: "Inter_400Regular", fontSize: 22, lineHeight: 28, letterSpacing: -0.2 },
    caption: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 },
    greeting: { fontFamily: "Inter_400Regular", fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
    /** The calm Home's one sentence, on a day with no work in it. */
    headline: { fontFamily: "Inter_300Light", fontSize: 42, lineHeight: 48, letterSpacing: -0.8 },
    /** The week's hours, large, with a faint "h" (owner, 2026-12-13). */
    figure: { fontFamily: "Inter_300Light", fontSize: 80, lineHeight: 88, letterSpacing: -4.4 },
    /** The time on the notifications step's lock screen. */
    clock: { fontFamily: "Inter_300Light", fontSize: 80, lineHeight: 88, letterSpacing: -4.4 },
  },
  /** The light text on the blue: headline, labels a step quieter, the faint decimal. */
  text: "#FFFFFF",
  textSecondary: "rgba(255, 255, 255, 0.8)",
  textFaint: "rgba(255, 255, 255, 0.5)",
} as const;

export const mobileOnAccent = {
  /** Supporting text and icons beside the white headline. */
  secondary: "rgba(255, 255, 255, 0.84)",
  /** A step quieter: a date tile's weekday, an idle glyph. */
  tertiary: "rgba(255, 255, 255, 0.72)",
  /** A tinted tile or chip on the fill. */
  fill: "rgba(255, 255, 255, 0.16)",
  /** Dividers and tile edges on the fill. */
  hairline: "rgba(255, 255, 255, 0.24)",
} as const;

export const mobileColors = {
  ...colorTokens,
  ...MOBILE_LIGHT,
} as const;
export const darkMobileColors = {
  ...darkColorTokens,
  ...MOBILE_DARK,
} as const;
export type MobileColors = Record<keyof typeof mobileColors, string>;
/**
 * The week's cards over a deep calm picture: smoky blue glass that shows by its
 * fill alone, never an outline, with white words and pale blue labels, over
 * the picture gone soft behind them (owner, 2026-12-17). Every color here is
 * held to its contrast over every picture by `scene-contrast.test.ts`.
 */
export const calmGlassColors: MobileColors = {
  ...darkMobileColors,
  surface: "rgba(143, 163, 214, 0.14)",
  sidebarBackground: "rgba(143, 163, 214, 0.14)",
  cardBorder: "transparent",
  border: "rgba(255, 255, 255, 0.24)",
  borderSubtle: "rgba(255, 255, 255, 0.2)",
  textPrimary: "#FFFFFF",
  textSecondary: "rgba(255, 255, 255, 0.9)",
  textMuted: "rgba(255, 255, 255, 0.85)",
  textSubtle: "rgba(255, 255, 255, 0.85)",
  brand: "#C2D6FF",
  onBrandText: "#14203F",
  brandLight: "#C2D6FF",
  brandSoft: "rgba(194, 214, 255, 0.11)",
  brandBorder: "rgba(194, 214, 255, 0.4)",
  controlSecondaryBg: "rgba(194, 214, 255, 0.15)",
  controlSecondaryFg: "#DCE8FF",
  successText: "#A7F3C0",
  successSoft: "rgba(134, 239, 172, 0.14)",
  warningText: "#FDE08A",
  warningSoft: "rgba(253, 224, 138, 0.14)",
  dangerText: "#FFD6D6",
  dangerSoft: "rgba(254, 202, 202, 0.12)",
  surfaceSecondary: "rgba(255, 255, 255, 0.08)",
  surfaceMuted: "rgba(255, 255, 255, 0.08)",
  controlNeutralBg: "rgba(255, 255, 255, 0.14)",
  controlNeutralBorder: "rgba(255, 255, 255, 0.24)",
  selectedRowBg: "rgba(255, 255, 255, 0.08)",
  skeletonBase: "rgba(255, 255, 255, 0.16)",
  tileFill: "rgba(255, 255, 255, 0.08)",
  tileBorder: "transparent",
  boxBorder: "transparent",
  onDutyDot: "#A7F3C0",
  meterFill: "#A7F3C0",
  hoursShade1: "rgba(150, 180, 255, 0.14)",
  hoursShade2: "rgba(150, 180, 255, 0.28)",
  hoursShade3: "#4F70C8",
  hoursShade4: "#C2D6FF",
  hoursShadeText: "#FFFFFF",
  hoursShadeStrongText: "#14203F",
  matesFill: "rgba(255, 255, 255, 0.08)",
};
/** Its light twin over a pale picture: frosted white with a faint dark edge and dark words. */
export const calmFrostColors: MobileColors = {
  ...mobileColors,
  surface: "rgba(255, 255, 255, 0.8)",
  sidebarBackground: "rgba(255, 255, 255, 0.8)",
  cardBorder: "transparent",
  border: "rgba(24, 33, 58, 0.18)",
  borderSubtle: "rgba(24, 33, 58, 0.14)",
  textPrimary: "#18213A",
  textSecondary: "#343F5C",
  textMuted: "#3D4966",
  textSubtle: "#3D4966",
  brand: "#1E40AF",
  brandLight: "#1E40AF",
  brandSoft: "rgba(30, 64, 175, 0.14)",
  brandBorder: "rgba(30, 64, 175, 0.3)",
  controlSecondaryBg: "rgba(30, 64, 175, 0.14)",
  controlSecondaryFg: "#1E3A8A",
  successText: "#14532D",
  successSoft: "rgba(22, 101, 52, 0.14)",
  warningText: "#713F12",
  warningSoft: "rgba(146, 64, 14, 0.14)",
  dangerText: "#991B1B",
  dangerSoft: "rgba(185, 28, 28, 0.12)",
  surfaceSecondary: "rgba(24, 33, 58, 0.08)",
  surfaceMuted: "rgba(24, 33, 58, 0.08)",
  controlNeutralBg: "rgba(24, 33, 58, 0.1)",
  controlNeutralBorder: "rgba(24, 33, 58, 0.2)",
  selectedRowBg: "rgba(24, 33, 58, 0.08)",
  skeletonBase: "rgba(24, 33, 58, 0.12)",
  cardShadow: "transparent",
  tileFill: "rgba(24, 33, 58, 0.08)",
  tileBorder: "transparent",
  boxBorder: "transparent",
  onDutyDot: "#14532D",
  meterFill: "#166534",
  hoursShade1: "#D0DCFA",
  matesFill: "rgba(24, 33, 58, 0.08)",
};
/** Both, opaque, for Reduce Transparency: the same tones with nothing showing through. */
export const calmGlassSolidColors: MobileColors = {
  ...calmGlassColors,
  surface: "#4A5170",
  sidebarBackground: "#4A5170",
  cardBorder: "transparent",
  border: "#6F7899",
  borderSubtle: "#6A7292",
  textSecondary: "#E4E7EF",
  textMuted: "#DADDE6",
  textSubtle: "#DADDE6",
  surfaceSecondary: "#383F5C",
  surfaceMuted: "#383F5C",
  selectedRowBg: "#383F5C",
  controlNeutralBg: "#343B57",
  controlNeutralBorder: "#5C6688",
  controlSecondaryBg: "#2C3D6B",
  skeletonBase: "#343B57",
  brandSoft: "#2C3D6B",
  successSoft: "#1C4534",
  warningSoft: "#4A3D1C",
  dangerSoft: "#54292F",
  tileFill: "#383F5C",
  hoursShade1: "#586390",
  hoursShade2: "#5F70A6",
  matesFill: "#383F5C",
};
export const calmFrostSolidColors: MobileColors = {
  ...calmFrostColors,
  surface: "#FFFFFF",
  sidebarBackground: "#FFFFFF",
  cardBorder: "transparent",
  border: "#C3C8D4",
  borderSubtle: "#D0D5E0",
  surfaceSecondary: "#E6E9F1",
  surfaceMuted: "#E6E9F1",
  selectedRowBg: "#E6E9F1",
  controlNeutralBg: "#DFE3EC",
  controlNeutralBorder: "#C3C8D4",
  controlSecondaryBg: "#D5DEF6",
  skeletonBase: "#DFE3EC",
  brandSoft: "#D5DEF6",
  successSoft: "#D2E9DB",
  warningSoft: "#F3E3C5",
  dangerSoft: "#F6DADA",
  tileFill: "#E6E9F1",
  matesFill: "#E6E9F1",
};
/**
 * Named layout slots (section gap, card gap).
 *
 * The screen gutter is `SCREEN_GUTTER` in `components/screen-layout`, not
 * `screenX` here: it has to line up with the navigation bar's title, which is a
 * per-platform number, and this module is imported by nearly everything and
 * stays free of runtime platform checks.
 */
export const mobileSpacing = spacingTokens;
/** The 4/8/12/16/20/24/32/40/48 ramp — reach for this for ad-hoc spacing. */
export const mobileSpace = mobileSpacingTokens;
/** Control heights, 36/44/52: every button, field, search and segmented control. */
export const mobileControl = mobileControlTokens;
/** A pressable list row's minimum height, vertical padding and title-to-caption gap. */
export const mobileListRow = mobileListRowTokens;
/** Named radii for the three surface roles (card, control, pill). */
export const mobileRadii = radiusTokens;
/** Small-surface radius ramp for chips, inputs and inline badges. */
export const mobileRadius = mobileRadiusTokens;
export const mobileTypography = mobileTypographyTokens;
export const mobileBrandTypography = mobileBrandTypographyTokens;

/**
 * Avatar initials use the actual Inter medium face on both native platforms.
 * Render them with `fit="fixed"`: the disc is fixed, and scaled initials
 * truncated to "M.." inside it.
 */
export function mobileAvatarText(diameter: number): TextStyle {
  const { fontSize } = getAvatarTypography(diameter);
  return {
    fontFamily: mobileTypography.fontFamily.medium,
    fontSize,
    lineHeight: Math.ceil(fontSize * 1.2),
    maxWidth: "100%",
    textAlign: "center",
  };
}
export const dubGridNavigationTheme = mobileNavigationTheme;
export const mobileBorderColorFromText = borderColorFromText;
/** Durations, springs and easing curves. See `shared/motion` for the hooks. */
export const mobileMotion = mobileMotionTokens;
/** Soft brand washes. Render them through `<GradientBackdrop>`, not by hand. */
export { getMobileIconToneColor as mobileIconToneColor };
export type { MobileIconToneName };

export const mobileSoftGradient = softGradientTokens;

/**
 * `brandWashLight`'s last stop is the *web* page colour (#F8FAFC), which is
 * what makes the wash dissolve into the page rather than ending as a band.
 * Mobile's page is a different colour, so the shared stops stop on the wrong
 * one and leave a visible seam partway down the screen.
 *
 * Re-tinted here rather than in `@dubgrid/design-tokens` for the same reason
 * the colour overrides above live here: that package is shared with the web
 * app, whose own gradient is correct as it stands.
 */
const MOBILE_BRAND_WASH_LIGHT = ["#F2F6FE", "#EDF3FD", MOBILE_LIGHT.background] as const;
const MOBILE_BRAND_WASH_DARK = ["#0A1222", "#04080F", MOBILE_DARK.background] as const;

export function mobileSoftGradientStops(
  kind: SoftGradientKind,
  isDark: boolean,
): readonly [string, string, string] {
  if (kind === "brandWash") {
    return isDark ? MOBILE_BRAND_WASH_DARK : MOBILE_BRAND_WASH_LIGHT;
  }
  const stops = getSoftGradientStops(kind, isDark);
  if (kind === "surfaceSheen" && isDark) {
    // The sheen dissolves into the card, which is darker on mobile than web.
    return [stops[0], stops[1], MOBILE_DARK.surface];
  }
  return stops;
}
export { getMobileEasingCurve as mobileEasingCurve };
export type {
  MobileDurationName,
  MobileEasingCurve,
  MobileEasingName,
  MobileElevation,
  MobileElevationLevel,
  MobileSpringConfig,
  MobileSpringName,
  SoftGradientKind,
};

/**
 * The named shadow levels, resolved for the current theme. Spread into a style:
 *
 *     card: { ...mobileElevation("card", isDark), backgroundColor: colors.surface }
 *
 * Android reads only `elevation`, and it paints nothing against a transparent
 * background, so the fill has to be on the same view.
 */
export function mobileElevation(
  level: MobileElevationLevel,
  isDark: boolean,
): MobileElevation & ViewStyle {
  // A card is a grouped list's section: flat, separated from the page by fill.
  return getMobileElevation(level === "card" ? "flat" : level, isDark);
}

/**
 * The room a clipping parent must leave around a view at `level`, or the
 * shadow is cut flat at the parent's bounds (a ScrollView's edge, an
 * `overflow: hidden` wrapper).
 */
export function mobileElevationExtent(
  level: MobileElevationLevel,
  isDark: boolean,
): MobileElevationExtent {
  return getMobileElevationExtent(level, isDark);
}

/**
 * `jobs.border_color` and `absence_types.border_color` both default to
 * `'transparent'` in the schema and the color picker never writes anything
 * else, so a stored border is almost always that sentinel. Rendering it (or
 * falling back to the chip's own fill) leaves the pill with no visible edge in
 * light mode, while dark mode derives one from the text. Fall back to the same
 * text-derived tint so both themes match.
 */
export function mobileVisiblePillBorder(
  border: string | null | undefined,
  textHex: string,
): string {
  const stored = border?.trim();
  if (!stored || stored.toLowerCase() === "transparent") return borderColorFromText(textHex);
  return stored;
}

export type MobilePillTone = {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
};

/**
 * User-picked hex colors from the backend are tuned for a white page and read
 * as blown-out on a dark surface, so remap them through the shared HSV
 * darkener. Theme tokens (mobileColors.*) are already theme-correct and must
 * NOT be passed through this a second time.
 */
export function mobileDarkenTone(tone: MobilePillTone, isDark: boolean): MobilePillTone {
  if (!isDark) return tone;

  const resolved = resolveShiftPillColors(
    { color: tone.backgroundColor, text: tone.textColor, border: tone.borderColor },
    true,
  );

  return {
    backgroundColor: resolved.color,
    borderColor: resolved.border,
    textColor: resolved.text,
  };
}

/**
 * How far the OS text-size setting is allowed to scale mobile type.
 *
 * React Native honours that setting with no ceiling of its own, and the OS
 * ceilings are high: iOS Larger Text reaches 310% and Android 200%. Uncapped, a
 * 17px row title renders at 53px, which no card layout survives.
 *
 * 1.5 is the ceiling for reading text. It gives someone who has raised their
 * text size most of what they asked for while leaving the page's furniture
 * able to hold its content.
 *
 * A cap is the second line of defence, not the first. The first is a layout
 * that grows: rows stack rather than sit in two columns, containers use
 * `minHeight` rather than `height`, and nothing that must stay readable is
 * pinned to a fixed width. The Your Week row is the worked example: it used to
 * put the shift name and the time in two columns with the time refusing to
 * shrink, so a raised text size squeezed the name into a column narrow enough
 * to break "Visiting Nursing" mid-word.
 *
 * Text inside a control is `fit` text (see `Text`), in two tiers. Chrome
 * holds its size whatever the setting: header titles beside their buttons,
 * the tab bar, avatar initials, date tiles, count dots. Labels the reader
 * acts on grow a little, to `MAX_FONT_SCALE_COMPACT` and no further: button,
 * pill, chip, segment and tab labels. 1.2 keeps a pill a pill and a pair of
 * side-by-side buttons on one line while still answering the setting.
 */
export const MAX_FONT_SCALE = 1.5;
export const MAX_FONT_SCALE_COMPACT = 1.2;

/**
 * The second limit, in points rather than as a multiplier: no text renders
 * larger than this, whatever the OS setting. Headlines are already large, so
 * they need the least help from text scaling and break a layout soonest: at
 * 1.5x a 28pt `display` became 42pt and a hero title broke mid-word beside
 * its date tile. Under this ceiling `display` scales to about 1.14x,
 * `heroMetric` 1.33x, `screenTitle` 1.45x, and everything from `title` down
 * keeps the full `MAX_FONT_SCALE`. `Text` applies it from the style's
 * `fontSize`; a style without one gets the multiplier alone.
 */
export const MAX_TEXT_SIZE = 32;

export const mobileText = mobileTypographyTokens.text satisfies Record<string, TextStyle>;

export const mobilePillOverflow = {
  displayContainer: {
    maxWidth: "100%",
    minWidth: 0,
  } satisfies ViewStyle,
  // One line like the interactive text: a pill that wraps stops being a pill,
  // and at a raised text size "Also Day Shift" became a three-line lozenge.
  // A display pill grows to its content and truncates only when the row
  // cannot hold it; render its text with `fit="compact"`.
  displayText: {
    flexShrink: 1,
  } satisfies TextStyle,
  interactiveContainer: {
    maxWidth: "100%",
    minWidth: 0,
    overflow: "hidden",
  } satisfies ViewStyle,
  interactiveText: {
    flexShrink: 1,
  } satisfies TextStyle,
} as const;

export type MobileTextVariant = keyof typeof mobileTypographyTokens.text;
// Keyed off fontWeight, not fontFamily: the family map carries an extra
// `base` alias that has no matching weight.
export type MobileTextWeight = keyof typeof mobileTypographyTokens.fontWeight;

/**
 * A typography token at a different weight, expressed the only way Inter
 * understands it: by swapping the font *family*.
 *
 * Inter is loaded as four separate single-weight family files, so weight is
 * a property of the family name, not of `fontWeight`. Reaching for the numeric
 * weight instead (`{ ...mobileText.body, fontWeight: "500" }`) leaves the two
 * disagreeing: iOS honours the family and renders regular, while Android goes
 * looking for a bold face this one-face family doesn't have and falls back to
 * the system font. Same style, two different typefaces.
 *
 * Inter is bundled through 700, so heavier requests resolve to bold.
 */
export function mobileTextWeighted(
  variant: MobileTextVariant,
  weight: MobileTextWeight,
): TextStyle {
  return {
    ...mobileTypographyTokens.text[variant],
    fontFamily: mobileTypographyTokens.fontFamily[weight],
  };
}

export function mobileInputText(
  weight: MobileTextWeight = "regular",
  fontLoaded = isFontLoaded(mobileTypographyTokens.fontFamily[weight]),
): TextStyle {
  if (fontLoaded) {
    return { fontFamily: mobileTypographyTokens.fontFamily[weight] };
  }

  return { fontWeight: mobileTypographyTokens.fontWeight[weight] };
}
