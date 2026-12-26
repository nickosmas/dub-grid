"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import type { GridmasterPersonRecord } from "@/features/gridmaster/person-record";
import { PersonSection } from "./PersonField";
import { formatMoment } from "./person-format";
import { describeUserAgent } from "@/features/gridmaster/user-agent-label";
import { MaybeHint } from "@/components/ui/hint";

/** Each history shows its newest entries until the reader asks for the rest. */
const HISTORY_PREVIEW = 3;

function describeConsent(consent: Record<string, boolean>): string {
  const choices = Object.entries(consent)
    .filter(([category]) => category !== "essential")
    .map(([category, allowed]) => `${category} ${allowed ? "on" : "off"}`);
  return choices.length > 0 ? `Essential, ${choices.join(", ")}` : "Essential only";
}

/** Terms accepted and cookie choices, newest first, with the device each was made on. */
export function PersonConsentCard({ record }: { record: GridmasterPersonRecord }) {
  const [showAllHistory, setShowAllHistory] = useState(false);
  const hiddenCount =
    Math.max(0, record.termsAcceptances.length - HISTORY_PREVIEW) +
    Math.max(0, record.cookieConsents.length - HISTORY_PREVIEW);
  const terms = showAllHistory
    ? record.termsAcceptances
    : record.termsAcceptances.slice(0, HISTORY_PREVIEW);
  const consents = showAllHistory
    ? record.cookieConsents
    : record.cookieConsents.slice(0, HISTORY_PREVIEW);

  return (
    <PersonSection title="Terms and consent">
      {record.termsAcceptances.length === 0 && record.cookieConsents.length === 0 ? (
        <EmptyState size="inline" title="No terms acceptance or cookie choice recorded" />
      ) : (
        <ul className="flex flex-col gap-2 text-[13px]">
          {terms.map((acceptance) => (
            <li key={`terms-${acceptance.version}-${acceptance.acceptedAt}`}>
              <span className="text-[var(--dg-color-text-primary)]">
                Accepted terms {acceptance.version}
              </span>{" "}
              <span className="dg-tabular-nums text-[var(--dg-color-text-muted)]">
                {formatMoment(acceptance.acceptedAt)}
              </span>
              {acceptance.userAgent ? (
                <MaybeHint content={acceptance.userAgent}>
                  <span className="block [overflow-wrap:anywhere] text-[var(--dg-color-text-muted)]">
                    {describeUserAgent(acceptance.userAgent)}
                  </span>
                </MaybeHint>
              ) : null}
            </li>
          ))}
          {consents.map((choice) => (
            <li key={`consent-${choice.createdAt}`}>
              <span className="text-[var(--dg-color-text-primary)]">
                Cookies: {describeConsent(choice.consent)}
                {choice.version ? ` (version ${choice.version})` : ""}
              </span>{" "}
              <span className="dg-tabular-nums text-[var(--dg-color-text-muted)]">
                {formatMoment(choice.createdAt)}
              </span>
              {choice.userAgent ? (
                <MaybeHint content={choice.userAgent}>
                  <span className="block [overflow-wrap:anywhere] text-[var(--dg-color-text-muted)]">
                    {describeUserAgent(choice.userAgent)}
                  </span>
                </MaybeHint>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {hiddenCount > 0 ? (
        <Button
          className="dg-btn dg-btn-ghost self-start"
          onClick={() => setShowAllHistory((shown) => !shown)}
        >
          {showAllHistory ? "Show fewer" : `Show ${hiddenCount} earlier`}
        </Button>
      ) : null}
    </PersonSection>
  );
}
