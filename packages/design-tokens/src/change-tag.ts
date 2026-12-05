/**
 * The fills of a published-change tag (New, Changed, Removed). The same in
 * both themes and on the blue hero, as on web Home's week card: a light fill
 * with dark text keeps the word readable and the color clear everywhere.
 */
export const changeTagColors = {
  new: { fill: "#BBF7D0", ink: "#14532D" },
  modified: { fill: "#FDE68A", ink: "#78350F" },
  deleted: { fill: "#FECACA", ink: "#7F1D1D" },
} as const;

export type ChangeTagKind = keyof typeof changeTagColors;
