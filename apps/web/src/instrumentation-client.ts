// Client-side Sentry initialization — routed through the dev-aware shim
// so the full SDK never loads in development (prevents manifest ENOENT errors).
//
// Consent model: error monitoring is a necessary operational service and runs
// for everyone. Session Replay records user sessions, so it is gated behind
// analytics consent and only attached once the user opts in (here at boot if
// already granted, or live via the consent-changed event).
import "@/lib/zod-jitless";
import {
  browserReportingEnabled,
  init,
  addIntegration,
  getClient,
  captureRouterTransitionStart,
  loadReplayIntegration,
} from "@/lib/sentry";
import { addressScrubber, scrubSpan } from "@/lib/telemetry-scrub";
import { beginNavigation } from "@/lib/top-progress";
import { getAnalyticsConsentSnapshot, subscribeToConsentChanges } from "@/components/CookieConsent";

function beforeSend(event: Record<string, unknown>) {
  const exception = event.exception as
    { values?: Array<{ stacktrace?: { frames?: Array<{ filename?: string }> } }> } | undefined;
  if (
    exception?.values?.[0]?.stacktrace?.frames?.some((frame) =>
      frame.filename?.includes("chrome-extension://"),
    )
  ) {
    return null;
  }
  return event;
}

// Read directly rather than through clientEnv, whose Zod schema would ship to
// every page, the landing page included. Next inlines the value at build time.
// eslint-disable-next-line no-restricted-syntax -- see above
const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;

const analyticsConsented = getAnalyticsConsentSnapshot();

/**
 * Loads Session Replay on demand and attaches it.
 *
 * Replay is the heaviest part of the browser SDK by a wide margin, and it is
 * useless without analytics consent — so it is imported here rather than at
 * module scope. Statically imported it shipped to every visitor of every page,
 * consent or not: the gate stopped it *recording*, never downloading, which is
 * the same mistake the PostHog provider used to make.
 */
async function attachSessionReplay(): Promise<void> {
  // loadReplayIntegration waits for the core SDK, which now loads
  // asynchronously as well — getClient() is undefined for the first moments of
  // the page, so checking it before that resolves would silently deny replay to
  // a consenting visitor.
  if (!browserReportingEnabled()) return;
  const replay = await loadReplayIntegration();
  if (!replay || !getClient()) return;
  // Consent can be withdrawn while the recorder downloads.
  if (!getAnalyticsConsentSnapshot()) {
    replayAttached = false;
    return;
  }
  replayIntegration = replay;
  addIntegration(replay);
}

init(() => ({
  dsn: SENTRY_DSN,
  enabled: !!SENTRY_DSN && browserReportingEnabled(),

  // Never at boot. Error monitoring is what has to be up immediately; replay
  // is attached afterwards, and only for a consenting visitor.
  integrations: [addressScrubber],

  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,
  enableLogs: true,

  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,

  // Do not send PII (emails, IPs) without explicit analytics consent
  sendDefaultPii: false,

  // Filter out browser extension errors
  beforeSend,
  beforeSendSpan: scrubSpan,
}));

// Attach Session Replay the moment the user grants analytics consent, without
// requiring a page reload. Guard against double-attach.
let replayAttached = false;

let replayIntegration: Awaited<ReturnType<typeof loadReplayIntegration>> = null;

function attachReplayOnce(): void {
  if (replayAttached) return;
  replayAttached = true;
  void attachSessionReplay().catch(() => {
    // A failed replay download must never take error monitoring with it.
    replayAttached = false;
  });
}

// Already consented on this load: attach after boot rather than during it, so
// the download never sits in front of first paint.
if (analyticsConsented) attachReplayOnce();

subscribeToConsentChanges(() => {
  if (!getAnalyticsConsentSnapshot()) {
    // Withdrawn: the recording ends now, not at the next page load.
    void replayIntegration?.stop?.();
    return;
  }
  if (replayIntegration) replayIntegration.start?.();
  else attachReplayOnce();
});

export const onRouterTransitionStart: typeof captureRouterTransitionStart = (href, ...rest) => {
  beginNavigation(href);
  return captureRouterTransitionStart(href, ...rest);
};
