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
 * themes. The 22 colored slots sit evenly around the hue wheel, neighbors
 * alternating lighter and deeper so no two read alike; stone and slate stay
 * muted. The owner accepted that white initials fall below AA on the lightest
 * fills: avatars are decorative, and every one sits beside the person's name.
 *
 * A staff member's stored `employees.avatar_color` is an index into this
 * array, so entries may be restyled but never reordered or removed.
 */
const AVATAR_HUES: AvatarHue[] = [
  { name: "red light", top: "#FFB9B6", bottom: "#F66C6D" },
  { name: "red", top: "#FD9F81", bottom: "#DF5F34" },
  { name: "orange light", top: "#FFBD92", bottom: "#EC7C10" },
  { name: "orange", top: "#FFC072", bottom: "#E09100" },
  { name: "yellow light", top: "#FFDE8E", bottom: "#E2AF00" },
  { name: "yellow", top: "#DBD270", bottom: "#B5A800" },
  { name: "lime light", top: "#D7EE91", bottom: "#AAC630" },
  { name: "lime", top: "#96CC7E", bottom: "#56A22A" },
  { name: "green light", top: "#8EE5A8", bottom: "#26BC69" },
  { name: "green", top: "#5ED3AE", bottom: "#00A47F" },
  { name: "teal light", top: "#5FE7D9", bottom: "#00B7A9" },
  { name: "teal", top: "#3FD1DB", bottom: "#009FA8" },
  { name: "cyan light", top: "#6CE0FF", bottom: "#00B0D3" },
  { name: "cyan", top: "#64C7FC", bottom: "#0098D2" },
  { name: "blue light", top: "#A9D2FF", bottom: "#44A2FF" },
  { name: "blue", top: "#9DB8FF", bottom: "#5F84F2" },
  { name: "indigo light", top: "#C7C8FF", bottom: "#948DFF" },
  { name: "indigo", top: "#C7A9FC", bottom: "#9D6FE2" },
  { name: "purple light", top: "#EBB7FF", bottom: "#C779E4" },
  { name: "purple", top: "#E99DDC", bottom: "#C65FB8" },
  { name: "pink light", top: "#FFB4D8", bottom: "#E96CAE" },
  { name: "pink", top: "#FB99AF", bottom: "#DD577D" },
  { name: "stone", top: "#E3C9A7", bottom: "#C19E6E" },
  { name: "slate", top: "#A3BDDD", bottom: "#6C8FBA" },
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
