import * as Sentry from "@/lib/sentry";

/**
 * realtime-js turns a dropped socket into a CHANNEL_ERROR on every channel it
 * carries: a close event becomes "socket closed: <code>" and a transport error
 * "channel error: transport failure" (normalizeChannelError). Both mean the
 * connection went away (a laptop sleeping, a throttled background tab missing
 * its heartbeat, iOS closing sockets when the phone locks), and the client
 * reconnects and rejoins by itself. A server refusal, such as an Unauthorized
 * join, has a different message and is not transient.
 */
export function isTransientRealtimeError(error: Error): boolean {
  const message = error.message;
  return (
    message.startsWith("socket closed:") ||
    message === "channel error: transport failure" ||
    message === "channel error: connection lost" ||
    message === "realtime channel error"
  );
}

/**
 * Consecutive transient errors on one subscription, with the tab visible and
 * the browser online, before the connection counts as stuck rather than
 * reconnecting. One drop raises one error per topic the subscription holds.
 */
export const STUCK_AFTER_ERRORS = 5;
/** While still stuck, report again every this many further errors. */
const STUCK_REPORT_EVERY = 10;

function pageCanConnect(): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return false;
  return true;
}

/**
 * The `onError` hook for realtime subscriptions. A refusal is reported at
 * once. A dropped socket only leaves a breadcrumb, because the client
 * reconnects and `onReconnectAfterError` refetches what was missed; it is
 * reported only when reconnecting keeps failing while the page is visible
 * and online.
 */
export function reportRealtimeError(
  error: Error,
  consecutiveErrorCount: number,
  source: string,
): void {
  const extra = { source, consecutiveErrorCount };
  if (!isTransientRealtimeError(error)) {
    Sentry.captureException(error, { extra });
    return;
  }
  Sentry.addBreadcrumb(
    "realtime",
    `${source}: ${error.message} (${consecutiveErrorCount} in a row)`,
  );
  if (consecutiveErrorCount < STUCK_AFTER_ERRORS) return;
  if ((consecutiveErrorCount - STUCK_AFTER_ERRORS) % STUCK_REPORT_EVERY !== 0) return;
  if (!pageCanConnect()) return;
  Sentry.captureException(
    new Error(`realtime not reconnecting: ${error.message}`, { cause: error }),
    { extra },
  );
}
