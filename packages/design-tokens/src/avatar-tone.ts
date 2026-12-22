export type AvatarTone = {
  /** A solid stand-in for the fill, its gradient's midpoint, where a gradient can't be drawn. */
  backgroundColor: string;
  /** The CSS fill: lighter at the top, deeper at the bottom. */
  background: string;
  gradientTop: string;
  gradientBottom: string;
  textColor: string;
};

type AvatarHue = {
  /** Documentation only, so the array stays readable. */
  name: string;
  top: string;
  bottom: string;
};

/**
 * A person's whole color identity is one row here. Every avatar in both apps
 * draws this same face, presence included, so someone looks the same in the
 * people table, on their own profile, and beside a cell they are editing.
 *
 * Palette Distinct (owner, 2026-12-20, replacing the B2 pastels and then
 * Vivid): a top-to-bottom gradient with white initials and no edge, the same
 * in both themes. The 24 colors were picked to sit as far apart as color
 * allows, every family from coral to ocean in light, medium and deep shades,
 * and each slot took the one nearest its Vivid color. The owner accepted
 * that white initials fall below AA on the lightest fills: avatars are
 * decorative, and every one sits beside the person's name.
 *
 * A staff member's stored `employees.avatar_color` is an index into this
 * array, so entries may be restyled but never reordered or removed.
 */
const AVATAR_HUES: AvatarHue[] = [
  { name: "coral", top: "#FF9E7B", bottom: "#E3683A" },
  { name: "brick", top: "#CC6551", bottom: "#B1250D" },
  { name: "copper", top: "#CD8F5A", bottom: "#AF6100" },
  { name: "deep olive", top: "#96884F", bottom: "#736100" },
  { name: "amber", top: "#E9BC6F", bottom: "#C98F00" },
  { name: "olive", top: "#ADAD60", bottom: "#888500" },
  { name: "light lime", top: "#AAD571", bottom: "#7BAF08" },
  { name: "green", top: "#68BE77", bottom: "#009B3C" },
  { name: "light emerald", top: "#79DBB7", bottom: "#00B68B" },
  { name: "forest", top: "#56977B", bottom: "#007451" },
  { name: "light cyan", top: "#77D3EF", bottom: "#00ADD1" },
  { name: "teal", top: "#68B8B4", bottom: "#009390" },
  { name: "blue", top: "#64AEF1", bottom: "#0084DB" },
  { name: "royal blue", top: "#6482D9", bottom: "#3755C5" },
  { name: "light indigo", top: "#B4C0FF", bottom: "#8894E4" },
  { name: "violet", top: "#AA97F6", bottom: "#8566E0" },
  { name: "raspberry", top: "#C46290", bottom: "#A7236C" },
  { name: "deep purple", top: "#9E6FC6", bottom: "#7E3BAE" },
  { name: "light purple", top: "#E6A8FF", bottom: "#C574E4" },
  { name: "fuchsia", top: "#D481C9", bottom: "#B54BAA" },
  { name: "light pink", top: "#FFA5C6", bottom: "#E1709E" },
  { name: "rose", top: "#EB7C8C", bottom: "#CF405F" },
  { name: "stone", top: "#C3AE9F", bottom: "#9E8571" },
  { name: "ocean", top: "#5490AE", bottom: "#006B91" },
];

const AVATAR_TEXT = "#FFFFFF";

function midpoint(top: string, bottom: string): string {
  const channel = (hex: string, offset: number) =>
    Number.parseInt(hex.slice(offset, offset + 2), 16);
  return `#${[1, 3, 5]
    .map((offset) =>
      Math.round((channel(top, offset) + channel(bottom, offset)) / 2)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")
    .toUpperCase()}`;
}

function hashSeed(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (Math.imul(31, hash) + value.charCodeAt(index)) | 0;
  }
  return Math.abs(hash);
}

/** How many colors a stored `avatar_color` can name (0 to this minus one). */
export const AVATAR_PALETTE_SIZE = AVATAR_HUES.length;

function hueFor(seed: string, color: number | null | undefined): AvatarHue {
  if (color != null && Number.isInteger(color) && color >= 0 && color < AVATAR_HUES.length) {
    return AVATAR_HUES[color];
  }
  return AVATAR_HUES[hashSeed(seed) % AVATAR_HUES.length];
}

/**
 * A person's color identity.
 *
 * Prefer the linked account id so presence, the signed-in avatar, and the
 * people table agree for anyone who can log in: those surfaces only ever know
 * one id or the other, and seeding them differently gave the same person two
 * colors. Staff with no account fall back to their employee id.
 */
export function resolveAvatarSeed(person: { userId?: string | null; id: string }): string {
  return person.userId ?? person.id;
}

/**
 * `color` is the person's stored, balanced `avatar_color` in the organization
 * being viewed. Without one (no staff row, as for a Gridmaster), the seed's
 * hash picks the color. The theme no longer changes it (`_isDark` stays so
 * callers needn't change): the gradient reads on either ground.
 */
export function getAvatarTone(seed: string, _isDark = false, color?: number | null): AvatarTone {
  const { top, bottom } = hueFor(seed, color);
  return {
    backgroundColor: midpoint(top, bottom),
    background: `linear-gradient(180deg, ${top} 0%, ${bottom} 100%)`,
    gradientTop: top,
    gradientBottom: bottom,
    textColor: AVATAR_TEXT,
  };
}
