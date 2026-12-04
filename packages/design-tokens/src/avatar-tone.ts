export type AvatarTone = {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
};

type AvatarSurface = {
  background: string;
  border: string;
  text: string;
};

type AvatarHue = {
  /** Documentation only, so the array stays readable. */
  name: string;
  light: AvatarSurface;
  dark: AvatarSurface;
};

/**
 * A person's whole color identity is one row here. Every avatar in both apps
 * draws this same chip, presence included, so someone looks the same in the
 * people table, on their own profile, and beside a cell they are editing.
 *
 * Palette B2 (owner, 2026-12-03): a light and a stronger pastel for each of
 * eleven color families, then stone and slate, all with dark initials.
 * Neighboring families alternate lightness so every pair of fills stays at
 * least 0.05 OKLab deltaE apart in both themes; tests also hold every
 * text/background pair at WCAG AA.
 *
 * A staff member's stored `employees.avatar_color` is an index into this
 * array, so entries may be restyled but never reordered or removed.
 */
const AVATAR_HUES: AvatarHue[] = [
  {
    name: "red light",
    light: { background: "#FED4D1", border: "#FCB8B5", text: "#733A39" },
    dark: { background: "#8F5755", border: "#A96E6C", text: "#FFEDEC" },
  },
  {
    name: "red",
    light: { background: "#FEA28C", border: "#EA8F7A", text: "#693327" },
    dark: { background: "#7A3526", border: "#934C3C", text: "#EED0C9" },
  },
  {
    name: "orange light",
    light: { background: "#FEC1A5", border: "#EAAE92", text: "#703E25" },
    dark: { background: "#7D4D36", border: "#96644C", text: "#F0D4C8" },
  },
  {
    name: "orange",
    light: { background: "#E69D63", border: "#D28A50", text: "#592E04" },
    dark: { background: "#613201", border: "#7D450F", text: "#EAD2C1" },
  },
  {
    name: "yellow light",
    light: { background: "#F7DDA3", border: "#E3C990", text: "#60490C" },
    dark: { background: "#7C6633", border: "#947D4A", text: "#FEF4DE" },
  },
  {
    name: "yellow",
    light: { background: "#D1BE63", border: "#BEAB4F", text: "#514501" },
    dark: { background: "#5A4D02", border: "#73630A", text: "#DDD8BE" },
  },
  {
    name: "lime light",
    light: { background: "#CBD99E", border: "#B8C68B", text: "#48531B" },
    dark: { background: "#56612E", border: "#6D7844", text: "#DEE5CB" },
  },
  {
    name: "lime",
    light: { background: "#96BF70", border: "#84AB5D", text: "#2E4514" },
    dark: { background: "#2C4A01", border: "#41601E", text: "#CFDDC5" },
  },
  {
    name: "green light",
    light: { background: "#BEEFC0", border: "#ABDBAD", text: "#2D5931" },
    dark: { background: "#4C754F", border: "#638D65", text: "#EBFFEC" },
  },
  {
    name: "green",
    light: { background: "#79D4A1", border: "#65C18F", text: "#145234" },
    dark: { background: "#015D38", border: "#24744D", text: "#C5DFCF" },
  },
  {
    name: "teal light",
    light: { background: "#97E3CF", border: "#84CFBC", text: "#025B4B" },
    dark: { background: "#206859", border: "#3B8070", text: "#CAE9E0" },
  },
  {
    name: "teal",
    light: { background: "#40C7BD", border: "#21B3AA", text: "#014743" },
    dark: { background: "#014A46", border: "#01635D", text: "#BFDFDC" },
  },
  {
    name: "cyan light",
    light: { background: "#9FEFFA", border: "#8BDCE6", text: "#005860" },
    dark: { background: "#27757E", border: "#428D96", text: "#EBFCFF" },
  },
  {
    name: "cyan",
    light: { background: "#57CFEF", border: "#40BCDB", text: "#004E5E" },
    dark: { background: "#005769", border: "#006F85", text: "#BFDEE7" },
  },
  {
    name: "blue light",
    light: { background: "#9CDAFE", border: "#89C7EA", text: "#125472" },
    dark: { background: "#29617E", border: "#417997", text: "#C8E3F2" },
  },
  {
    name: "blue",
    light: { background: "#6FB6F4", border: "#5CA3E0", text: "#0D3D61" },
    dark: { background: "#00436F", border: "#1A5989", text: "#C5DAEE" },
  },
  {
    name: "indigo light",
    light: { background: "#D8DDFF", border: "#C1C8FE", text: "#444878" },
    dark: { background: "#5F6494", border: "#767CAD", text: "#EFF1FF" },
  },
  {
    name: "indigo",
    light: { background: "#BEB1FF", border: "#AB9EEE", text: "#463C6C" },
    dark: { background: "#4E417F", border: "#645898", text: "#D7D4EE" },
  },
  {
    name: "purple light",
    light: { background: "#DAC5FD", border: "#C7B2E9", text: "#554271" },
    dark: { background: "#63507E", border: "#7A6796", text: "#DFD6EF" },
  },
  {
    name: "purple",
    light: { background: "#CA99E3", border: "#B787CF", text: "#492C57" },
    dark: { background: "#522D64", border: "#69437C", text: "#E0D1E8" },
  },
  {
    name: "pink light",
    light: { background: "#FECEF4", border: "#EDB9E2", text: "#673B5F" },
    dark: { background: "#83587B", border: "#9C6F93", text: "#FFEBFA" },
  },
  {
    name: "pink",
    light: { background: "#F39FCD", border: "#DF8CBA", text: "#63324E" },
    dark: { background: "#723458", border: "#8B4A6F", text: "#EACFDC" },
  },
  {
    name: "stone",
    light: { background: "#D8CCBC", border: "#C4B9A9", text: "#664610" },
    dark: { background: "#5F574C", border: "#766D62", text: "#E9D8C2" },
  },
  {
    name: "slate",
    light: { background: "#B3BFCE", border: "#A1ACBB", text: "#25466F" },
    dark: { background: "#3F4955", border: "#545F6C", text: "#C8D9EF" },
  },
];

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
 * hash picks the color.
 */
export function getAvatarTone(seed: string, isDark = false, color?: number | null): AvatarTone {
  const hue = hueFor(seed, color);
  const surface = isDark ? hue.dark : hue.light;
  return {
    backgroundColor: surface.background,
    borderColor: surface.border,
    textColor: surface.text,
  };
}
