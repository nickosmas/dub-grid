"use client";

import { recordGuideFinished } from "@/features/onboarding/client/api";
import * as Sentry from "@/lib/sentry";
import { CoachMarks } from "./CoachMarks";
import { closeGuides, useGuideState } from "./guide-store";
import { scheduleTourSteps, type ScheduleTourFacts } from "./schedule-tour";

/** Runs the tour of the Schedule once it is chosen and the page has loaded. */
export function ScheduleTour({ orgId, ...facts }: ScheduleTourFacts & { orgId: string }) {
  const { guide } = useGuideState();
  if (guide !== "schedule-tour") return null;

  return (
    <CoachMarks
      steps={scheduleTourSteps(facts)}
      endLabel="End tour"
      onEnd={closeGuides}
      onDone={() => {
        closeGuides();
        // Nothing on screen waits for this, so a failure is only reported.
        recordGuideFinished(orgId, "schedule-tour").catch(Sentry.captureException);
      }}
    />
  );
}
