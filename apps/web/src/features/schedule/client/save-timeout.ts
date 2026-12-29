import { fetchWithTimeout, isRequestTimeout } from "@/lib/fetch-with-timeout";

/** One cell, or one batch of up to 50. */
export const CELL_SAVE_TIMEOUT_MS = 30_000;
/** Work over a whole period: publishing (60 seconds on the server), a repeating shift, an import. */
export const PERIOD_SAVE_TIMEOUT_MS = 90_000;

/** A save that got no answer in time. It may still have landed, so the caller reads again. */
export class ScheduleSaveTimeoutError extends Error {
  constructor() {
    super("That took too long, so it may not have saved. Check the schedule, then try again.");
    this.name = "ScheduleSaveTimeoutError";
  }
}

export async function fetchScheduleSave(
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  try {
    const response = await fetchWithTimeout(input, init, timeoutMs);
    // Read here, since the deadline can pass between the headers and the body.
    const body = await response.text();
    return new Response(body || null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch (error) {
    throw isRequestTimeout(error) ? new ScheduleSaveTimeoutError() : error;
  }
}

/** The timeout's own words when that is why a save failed, otherwise `message`. */
export function saveFailedMessage(error: unknown, message: string): string {
  return error instanceof ScheduleSaveTimeoutError ? error.message : message;
}
