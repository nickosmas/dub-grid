// @vitest-environment node
import * as Sentry from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { addressScrubber, scrubAddresses, scrubSpan } from "./telemetry-scrub";

const LINK = "https://app.test/accept-invite?token=one-time&email=nurse%40example.com&from=mail";
const CLEAN = "https://app.test/accept-invite?token=[REDACTED]&email=[REDACTED]&from=mail";

describe("scrubAddresses", () => {
  it("takes tokens and emails out and keeps the rest of the address", () => {
    expect(scrubAddresses(LINK)).toBe(CLEAN);
    expect(scrubAddresses("token_hash=abc&type=recovery")).toBe(
      "token_hash=[REDACTED]&type=recovery",
    );
    expect(scrubAddresses("https://app.test/#access_token=abc&x=1")).toBe(
      "https://app.test/#access_token=[REDACTED]&x=1",
    );
  });

  it("finds them in an address encoded into another", () => {
    expect(scrubAddresses("/login?next=%2Faccept-invite%3Ftoken%3Dabc%26from%3Dmail")).toBe(
      "/login?next=%2Faccept-invite%3Ftoken%3D[REDACTED]%26from%3Dmail",
    );
  });

  it("leaves ordinary text and lookalike names alone", () => {
    const text = "status_code=404 for /people?sort=name&postcode=94110";
    expect(scrubAddresses(text)).toBe(text);
  });
});

describe("addressScrubber", () => {
  it("covers a page view's trace, its spans and what led to an error", () => {
    const event = addressScrubber.processEvent({
      type: "transaction",
      transaction: "/accept-invite",
      request: { url: LINK, headers: { Referer: LINK } },
      contexts: { trace: { data: { "url.full": LINK, "http.status_code": 200 } } },
      spans: [{ description: `GET ${LINK}`, data: { "http.query": "?token=one-time" } }],
      breadcrumbs: [{ data: { from: LINK, to: "/login" } }],
    });
    expect(JSON.stringify(event)).not.toMatch(/one-time|nurse/);
    expect(event.contexts.trace.data["http.status_code"]).toBe(200);
    expect(event.request.url).toBe(CLEAN);
  });

  it("covers a replay's list of pages and a span sent on its own", () => {
    expect(addressScrubber.processEvent({ type: "replay_event", urls: [LINK] }).urls).toEqual([
      CLEAN,
    ]);
    expect(scrubSpan({ description: LINK, data: {} }).description).toBe(CLEAN);
  });
});

describe("what Sentry is sent", () => {
  it("holds no token from a page view or an error", async () => {
    const sent: string[] = [];
    Sentry.init({
      dsn: "https://key@o1.ingest.sentry.io/1",
      tracesSampleRate: 1,
      integrations: [addressScrubber],
      beforeSendSpan: scrubSpan,
      transport: () => ({
        send: async (envelope: unknown) => {
          sent.push(JSON.stringify(envelope));
          return {};
        },
        flush: async () => true,
      }),
    });
    Sentry.startSpan(
      { name: LINK, op: "pageload", attributes: { "sentry.source": "url", "url.full": LINK } },
      () => Sentry.startSpan({ name: `GET ${LINK}` }, () => {}),
    );
    Sentry.captureException(new Error(`Failed on ${LINK}`));
    await Sentry.flush(2_000);
    await Sentry.close();

    const all = sent.join();
    expect(all.includes('"type":"transaction"')).toBe(true);
    expect(all.includes('"type":"event"')).toBe(true);
    // Sentry quotes this file around the error, so look for the values where they stood.
    expect(all.match(/token=(?!\[REDACTED\])[^&"]{0,20}|nurse%40/g)).toBeNull();
  });
});
