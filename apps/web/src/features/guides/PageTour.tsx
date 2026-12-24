"use client";

import { recordGuideFinished } from "@/features/onboarding/client/api";
import * as Sentry from "@/lib/sentry";
import { CoachMarks } from "./CoachMarks";
import type { CoachStep, PageView } from "./coach-steps";
import { closeGuides, useGuideState } from "./guide-store";
import { isLesson, type TourId } from "./guides";

interface PageTourProps {
  orgId: string;
  /** The tours this page has. Another one stays waiting for its own page. */
  tours: Partial<Record<TourId, () => CoachStep[]>>;
  /** Shows a view for as long as the tour is about it; null puts the page back. */
  onView?: (view: PageView | null) => void;
}

/** Runs a tour of a page once it is chosen and the page has loaded. */
export function PageTour({ orgId, tours, onView }: PageTourProps) {
  const { guide } = useGuideState();
  const steps = guide && !isLesson(guide) ? tours[guide] : undefined;
  if (!guide || !steps) return null;

  const end = () => {
    onView?.(null);
    closeGuides();
  };

  return (
    <CoachMarks
      key={guide}
      steps={steps()}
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
