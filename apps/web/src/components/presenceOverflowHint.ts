const NAMED = 3;

/** Who the "+N" face stands for: up to three names, then how many more. */
export function presenceOverflowHint(names: readonly string[]): string {
  if (names.length === 0) return "";
  if (names.length === 1) return `Also online: ${names[0]}`;
  if (names.length <= NAMED) {
    return `Also online: ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  return `Also online: ${names.slice(0, NAMED).join(", ")} and ${names.length - NAMED} more`;
}
