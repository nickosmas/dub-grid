/** The dot colors offered for a schedule note; any other can be picked as a custom color. */
export const SCHEDULE_NOTE_COLORS = [
  { name: "Blue", value: "#2563EB" },
  { name: "Green", value: "#16A34A" },
  { name: "Amber", value: "#D97706" },
  { name: "Red", value: "#DC2626" },
  { name: "Purple", value: "#9333EA" },
  { name: "Pink", value: "#DB2777" },
  { name: "Teal", value: "#0D9488" },
  { name: "Gray", value: "#64748B" },
] as const;

export const DEFAULT_SCHEDULE_NOTE_COLOR = SCHEDULE_NOTE_COLORS[0].value;
