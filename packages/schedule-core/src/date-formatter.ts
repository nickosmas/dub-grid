const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The en-US formatter for these options, built once. Creating one costs far
 * more than formatting with it (about half a millisecond in Hermes), and a
 * calendar asks for hundreds per render. `timeZone` is required so a cached
 * formatter never holds a device time zone that has since changed.
 */
export function dateFormatter(
  options: Intl.DateTimeFormatOptions & { timeZone: string },
): Intl.DateTimeFormat {
  const key = JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", options);
    formatters.set(key, formatter);
  }
  return formatter;
}
