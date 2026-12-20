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
 * Palette Vivid (owner, 2026-12-20, replacing the B2 pastels): a bright
 * top-to-bottom gradient with white initials and no edge, the same in both
 * themes, taken a tad darker the same day so faces stand out on white. The 22 colored slots sit evenly around the hue wheel, neighbors
 * alternating lighter and deeper so no two read alike; stone and slate stay
 * muted. The owner accepted that white initials fall below AA on the lightest
 * fills: avatars are decorative, and every one sits beside the person's name.
 *
 * A staff member's stored `employees.avatar_color` is an index into this
 * array, so entries may be restyled but never reordered or removed.
 */
const AVATAR_HUES: AvatarHue[] = [
  { name: "red light", top: "#FFA5A2", bottom: "#E85F61" },
  { name: "red", top: "#EF9275", bottom: "#D15226" },
  { name: "orange light", top: "#FDAB73", bottom: "#DC7100" },
  { name: "orange", top: "#F2B365", bottom: "#D08600" },
  { name: "yellow light", top: "#F6CF73", bottom: "#D3A300" },
  { name: "yellow", top: "#CEC563", bottom: "#A89B00" },
  { name: "lime light", top: "#CAE084", bottom: "#9DB91A" },
  { name: "lime", top: "#8ABF72", bottom: "#4A9618" },
  { name: "green light", top: "#81D89C", bottom: "#01AF5D" },
  { name: "green", top: "#50C6A1", bottom: "#009774" },
  { name: "teal light", top: "#4FDACC", bottom: "#00A99C" },
  { name: "teal", top: "#2AC4CE", bottom: "#00929A" },
  { name: "cyan light", top: "#53D3F5", bottom: "#00A3C3" },
  { name: "cyan", top: "#56BAEF", bottom: "#008BC0" },
  { name: "blue light", top: "#91C6FF", bottom: "#2E95F5" },
  { name: "blue", top: "#8CABFA", bottom: "#5477E5" },
  { name: "indigo light", top: "#B8B9FF", bottom: "#8880F5" },
  { name: "indigo", top: "#BA9CEF", bottom: "#9163D5" },
  { name: "purple light", top: "#E0A8F5", bottom: "#BA6CD6" },
  { name: "purple", top: "#DB91CF", bottom: "#B952AB" },
  { name: "pink light", top: "#FBA0CD", bottom: "#DB60A2" },
  { name: "pink", top: "#EE8DA3", bottom: "#CF4A71" },
  { name: "stone", top: "#D6BD9B", bottom: "#B49262" },
  { name: "slate", top: "#97B0D0", bottom: "#6083AD" },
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
