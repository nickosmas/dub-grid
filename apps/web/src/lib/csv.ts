export type CsvCell = string | number | null | undefined;

const PLAIN_NUMBER = /^-?\d[\d,]*(\.\d+)?%?$/;
const FORMULA_START = /^'*[=+\-@\t\r]/;

/**
 * One CSV cell. Text a spreadsheet would run as a formula starts with an
 * apostrophe, which it shows as text (OWASP CSV injection). A number and the
 * empty cell's "-" stay as they are, and text already written that way takes
 * one more apostrophe, so `unguardCsvField` always gives back what was there.
 */
export function csvField(value: CsvCell): string {
  if (value == null) return "";
  const raw = String(value);
  const safe = FORMULA_START.test(raw) && raw !== "-" && !PLAIN_NUMBER.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** A cell as it was before `csvField` guarded it. */
export function unguardCsvField(value: string): string {
  return /^'+[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

/** Every CSV file we write. The byte order mark tells Excel it is UTF-8, so accented names open intact. */
export function buildCsv(
  headers: readonly CsvCell[],
  rows: readonly (readonly CsvCell[])[],
): string {
  return "\uFEFF" + [headers, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n");
}
