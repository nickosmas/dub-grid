const REMOVED = "[REDACTED]";
const NAMES = "access_token|refresh_token|token_hash|token|code|otp|password|secret|email";
/** A query value, in an address, on its own, or inside an address encoded into another. */
const PRIVATE_QUERY = new RegExp(`(^|[?&#])(${NAMES})=[^&#\\s"']*`, "gi");
const PRIVATE_ENCODED_QUERY = new RegExp(
  `(%3F|%26|%23)(${NAMES})%3D(?:(?!%26|%23)[^&#\\s"'])*`,
  "gi",
);

/** Takes one-time links' tokens and people's emails out of any address in `text`. */
export function scrubAddresses(text: string): string {
  return text
    .replace(PRIVATE_QUERY, `$1$2=${REMOVED}`)
    .replace(PRIVATE_ENCODED_QUERY, `$1$2%3D${REMOVED}`);
}

function scrubDeep(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubAddresses(value);
  if (!value || typeof value !== "object" || depth > 12) return value;
  if (Array.isArray(value)) return value.map((item) => scrubDeep(item, depth + 1));
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, scrubDeep(item, depth + 1)]),
  );
}

/** Where Sentry keeps an address: errors, traces and replays alike. */
const ADDRESS_FIELDS = [
  "message",
  "logentry",
  "transaction",
  "request",
  "contexts",
  "spans",
  "breadcrumbs",
  "exception",
  "extra",
  "tags",
  "urls",
] as const;

export function scrubEvent<E extends object>(event: E): E {
  const fields = event as Record<string, unknown>;
  for (const field of ADDRESS_FIELDS) {
    if (field in fields) fields[field] = scrubDeep(fields[field]);
  }
  return event;
}

export function scrubSpan<S extends object>(span: S): S {
  return scrubDeep(span) as S;
}

/**
 * Runs on every kind of event, which `beforeSend` does not: a page view's trace
 * carries its full address, and an invitation or sign-in link is one.
 */
export const addressScrubber = {
  name: "AddressScrubber",
  processEvent: scrubEvent,
};
