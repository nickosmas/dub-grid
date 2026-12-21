/** What a plain shift hint needs from a hover card entry. */
export interface PlainShiftHintEntry {
  label: string;
  timeLabel: string | null;
  departed?: boolean;
  /** The other focus area this shift is worked in, when it isn't the section's own. */
  crossFocusAreaName?: string | null;
  /** The shift crosses midnight, so the pill wears a "+1". */
  endsNextDay?: boolean;
}

/**
 * The lines a pill's tooltip reads when the organization turns shift hover
 * cards off: "{shift}, {time}" for each shift still on the day, then what the
 * pill's marks mean ("Works in East Wing", "Ends the next day").
 */
export function plainShiftHintLines(entries: readonly PlainShiftHintEntry[]): string[] {
  const lines: string[] = [];
  const add = (line: string) => {
    if (!lines.includes(line)) lines.push(line);
  };
  for (const entry of entries) {
    if (entry.departed) continue;
    // Hours and clock changes belong to the full card; the hint keeps the time.
    const time = entry.timeLabel?.split(" · ")[0]?.trim();
    add(time ? `${entry.label}, ${time}` : entry.label);
  }
  for (const entry of entries) {
    if (entry.departed) continue;
    if (entry.crossFocusAreaName) add(`Works in ${entry.crossFocusAreaName}`);
  }
  if (entries.some((entry) => !entry.departed && entry.endsNextDay)) add("Ends the next day");
  return lines;
}
