/** The calm pill's own label for the next shift; the arriving-late pill keeps "Your shift". */
export const NEXT_SHIFT_LABEL = "Next shift";

type Label = { text: string; namesTheDay?: true };

/** Labels by how far off the shift is, one dealt each time Home opens, like the picture. */
const LABELS = {
  tomorrow: [
    { text: "See you tomorrow", namesTheDay: true },
    { text: "Up next" },
    { text: "Coming up" },
  ],
  thisWeek: [{ text: "Coming up" }, { text: "Up next" }, { text: "Next on your schedule" }],
  later: [{ text: "Up next" }, { text: "Coming up" }, { text: "Next on your schedule" }],
} satisfies Record<string, readonly Label[]>;

/** Every label the next-shift pill can take, whichever is dealt. */
export const NEXT_SHIFT_LABELS: readonly string[] = [
  ...new Set(Object.values(LABELS).flatMap((pool) => pool.map((label) => label.text))),
];

const DAY_MS = 86_400_000;

/** Whole days from `fromDate` to `toDate`, both "YYYY-MM-DD". */
export function daysBetween(fromDate: string, toDate: string): number {
  return Math.round(
    (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / DAY_MS,
  );
}

/**
 * The pill's words: a label dealt from those for how far off the shift is,
 * then when it starts. A label that names the day leaves only the time:
 * "Up next" "Saturday, 7:00 AM", "See you tomorrow" "7:00 AM".
 */
export function calmPillWords(
  next: { label: string; when: string; date: string },
  todayDate: string,
  deal: number,
): { label: string; detail: string | null } {
  const days = daysBetween(todayDate, next.date);
  if (next.label !== NEXT_SHIFT_LABEL || days < 1) {
    return { label: next.label, detail: next.when };
  }
  const pool: readonly Label[] =
    days === 1 ? LABELS.tomorrow : days <= 6 ? LABELS.thisWeek : LABELS.later;
  const label = pool[((deal % pool.length) + pool.length) % pool.length]!;
  const text = label.text;
  if (!label.namesTheDay) return { label: text, detail: next.when };
  return { label: text, detail: next.when.match(/\d{1,2}:\d{2} [AP]M$/)?.[0] ?? null };
}

/**
 * The pill names what's next from today, so it shows only on the week that
 * holds today: on a past or later week it would read as that week's (owner,
 * 2026-12-13).
 */
export function isCalmPillWeek(
  range: { startDate: string; endDate: string },
  todayDate: string,
): boolean {
  return range.startDate <= todayDate && todayDate <= range.endDate;
}
