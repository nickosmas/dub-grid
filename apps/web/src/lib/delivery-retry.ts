/** Waits before the second and third attempts; the work runs after a response, so it stays short. */
export const DELIVERY_RETRY_DELAYS_MS = [250, 1000] as const;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs `attempt` until it gives an outcome `shouldRetry` accepts, at most once
 * per delay plus one, and returns the last outcome either way. A thrown error
 * counts as an outcome only through `shouldRetry`'s `error`.
 */
export async function withDeliveryRetries<T>(
  attempt: () => Promise<T>,
  shouldRetry: (outcome: { value?: T; error?: unknown }) => boolean,
  delaysMs: readonly number[] = DELIVERY_RETRY_DELAYS_MS,
): Promise<T> {
  for (let index = 0; ; index += 1) {
    let outcome: { value?: T; error?: unknown };
    try {
      outcome = { value: await attempt() };
    } catch (error) {
      outcome = { error };
    }
    const delay = delaysMs[index];
    if (delay === undefined || !shouldRetry(outcome)) {
      if ("error" in outcome) throw outcome.error;
      return outcome.value as T;
    }
    await wait(delay);
  }
}

/**
 * A database error worth another try: a lost connection, a timeout, an
 * overloaded server or a lost race. A refused row (constraint, bad value,
 * permission) fails the same way again.
 */
export function isTransientDbError(error: { code?: string | null } | null | undefined): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  if (code === "") return true;
  return /^(08|53|57P|40001|40P01)/.test(code) || code === "PGRST000" || code === "PGRST003";
}
