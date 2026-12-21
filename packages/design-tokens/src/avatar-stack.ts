/** Faces drawn before the rest become a count. */
export const AVATAR_STACK_MAX_FACES = 3;

export interface AvatarStackGeometry {
  size: number;
  /** The ground-colored ring that parts a face from the one it covers. */
  ring: number;
  /** How far each face tucks under the next. */
  overlap: number;
  /** The space between a chip's leading dot and the first face. */
  countGap: number;
  /** The chip a stack sits in when it stands alone, led by its icon. */
  chip: { paddingVertical: number; paddingStart: number; paddingEnd: number; radius: number };
}

/**
 * One stack's measurements from its face size, the same on web and mobile
 * (owner, 2026-12-20): a quarter of each face tucks under the next.
 */
export function getAvatarStackGeometry(size: number): AvatarStackGeometry {
  const paddingVertical = Math.round(size * 0.18);
  return {
    size,
    ring: size >= 40 ? 3 : 2,
    overlap: Math.round(size * 0.25),
    countGap: Math.round(size * 0.25),
    chip: {
      paddingVertical,
      paddingStart: Math.round(size * 0.32),
      paddingEnd: Math.round(size * 0.4),
      radius: Math.round((size + paddingVertical * 2) * 0.36),
    },
  };
}

/**
 * The faces to draw and how many more there are. `total` covers lists that
 * hold only the first few of a larger group.
 */
export function splitAvatarStack<T>(
  people: readonly T[],
  total: number = people.length,
): { faces: T[]; overflow: number } {
  const faces = people.slice(0, AVATAR_STACK_MAX_FACES);
  return { faces, overflow: Math.max(0, total - faces.length) };
}

export function formatAvatarStackOverflow(overflow: number): string {
  return `+${overflow}`;
}

/**
 * The count sits in a last face of its own (owner, 2026-12-20): as large as
 * initials while it has two digits, smaller past that so it stays inside.
 */
export function getAvatarStackCountFontSize(size: number, overflow: number): number {
  const scale = formatAvatarStackOverflow(overflow).length > 3 ? 0.32 : 0.4;
  return Math.max(8, Math.round(size * scale));
}
