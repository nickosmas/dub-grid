// Server-side Sentry config — loaded by src/instrumentation.ts *only* in
// production (NODE_ENV !== "development").  See that file for the guard.
//
// Do NOT import this file directly; always go through src/instrumentation.ts
// so the dev early-return is respected.

import * as Sentry from "@sentry/nextjs";
import { scrubServerEvent } from "@/lib/sentry-server-scrub";
import { addressScrubber, scrubSpan } from "@/lib/telemetry-scrub";
import { errorReportingEnabled, errorReportingEnabledNow } from "@/lib/sentry-switch";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: !!process.env.SENTRY_DSN,

  tracesSampleRate: 0.1,

  // Do not send PII (emails, IPs) without explicit analytics consent
  sendDefaultPii: false,

  // Enable Sentry structured logs
  enableLogs: true,

  integrations: [addressScrubber],
  beforeSendSpan: scrubSpan,

  // The Gridmaster's Error Reporting switch covers what the SDK sends itself.
  beforeSend: async (event) => ((await errorReportingEnabled()) ? scrubServerEvent(event) : null),
  beforeSendTransaction: async (event) => ((await errorReportingEnabled()) ? event : null),
  beforeSendLog: (log) => (errorReportingEnabledNow() ? log : null),
});
