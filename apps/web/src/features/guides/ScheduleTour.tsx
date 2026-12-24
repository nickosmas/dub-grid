"use client";

import { recordGuideFinished } from "@/features/onboarding/client/api";
import * as Sentry from "@/lib/sentry";
import { CoachMarks } from "./CoachMarks";
import { closeGuides, useGuideState } from "./guide-store";
import type { CoachStep } from "./coach-steps";
import { isLesson, type TourId } from "./guides";
import { marksTourSteps, type MarksTourFacts } from "./marks-tour";
import { viewsTourSteps, type ScheduleView, type ViewsTourFacts } from "./views-tour";
import { scheduleTourSteps, type ScheduleTourFacts } from "./schedule-tour";

type Facts = ScheduleTourFacts & MarksTourFacts & ViewsTourFacts;

const TOURS: Record<TourId, (facts: Facts) => CoachStep[]> = {
  "schedule-tour": scheduleTourSteps,
  "marks-tour": marksTourSteps,
  "views-tour": viewsTourSteps,
};

/** Runs a tour of the Schedule once it is chosen and the page has loaded. */
export function ScheduleTour({
  orgId,
  onView,
  ...facts
}: Facts & {
  orgId: string;
  /** Shows a view for as long as the tour is about it; null puts the page back. */
  onView: (view: ScheduleView | null) => void;
}) {
  const { guide } = useGuideState();
  if (!guide || isLesson(guide)) return null;

  const end = () => {
    onView(null);
    closeGuides();
  };

  return (
    <CoachMarks
      key={guide}
      steps={TOURS[guide](facts)}
      endLabel="End tour"
      onView={onView}
      onEnd={end}
      onDone={() => {
        end();
        // Nothing on screen waits for this, so a failure is only reported.
        recordGuideFinished(orgId, guide).catch(Sentry.captureException);
      }}
    />
  );
}
