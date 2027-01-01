/**
 * The schedule grid's light-theme neutrals as literals, since paper is white
 * whatever theme the app is in. Each mirrors the `--dg-color-*` token named
 * beside it, so paper reads like the grid.
 */
export const PRINT_INK = {
  /** `--dg-color-grid-divider-strong`: the rule under the header and between weeks. */
  divider: "#171717",
  /** Section titles. */
  heading: "#171717",
  /** `--dg-color-text-secondary`: names and dates. */
  text: "#262626",
  /** `--dg-color-text-muted`: tally labels and counts. */
  muted: "#525252",
  /** A zero count and a day with nothing on it, still well over AA on paper. */
  faint: "#636363",
  /** `--dg-color-border-strong`: the line above a section's totals. */
  borderStrong: "#A3A3A3",
  /** `--dg-color-border`: every line inside the table. */
  border: "#E5E5E5",
  /** `--dg-color-bg`: the Staff header cell. */
  headerFill: "#FCFCFC",
  surface: "#FFFFFF",
  /** Away days, and an absence's stripes in black and white. */
  quietFill: "#F0F0F0",
  /** The rule between the DubGrid lockup and the organization's name. */
  brandRule: "#D4D4D4",
} as const;

/** An absence in black and white: gray stripes, so it never reads as a worked shift. */
export const PRINT_MONO_STRIPES = `repeating-linear-gradient(135deg, ${PRINT_INK.surface} 0 4px, ${PRINT_INK.border} 4px 8px)`;
export const PRINT_MONO_BORDER = `1px solid ${PRINT_INK.muted}`;

/** The grid's tint on a shift's daily total, where the day has a requirement. */
export const PRINT_COVERAGE = {
  met: { background: "#E3F4E9", color: "#166534" },
  short: { background: "#FBE5E5", color: "#991B1B" },
} as const;
