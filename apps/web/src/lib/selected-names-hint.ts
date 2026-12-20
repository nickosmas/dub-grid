/**
 * The hint behind a summary such as "4 selected" or "4 staff": the first few
 * names, then how many more ("Ana, Ben, Cal and 2 more"). Null for fewer than
 * two names, since a single pick is already shown by name.
 */
export function selectedNamesHint(names: readonly string[], shown = 3): string | null {
  const unique = [...new Set(names.filter(Boolean))];
  if (unique.length < 2) return null;
  if (unique.length <= shown) {
    return `${unique.slice(0, -1).join(", ")} and ${unique[unique.length - 1]}`;
  }
  return `${unique.slice(0, shown).join(", ")} and ${unique.length - shown} more`;
}
