"use client";

import { PageTour } from "./PageTour";
import type { PageView } from "./coach-steps";
import { marksTourSteps, type MarksTourFacts } from "./marks-tour";
import { scheduleTourSteps, type ScheduleTourFacts } from "./schedule-tour";
import { viewsTourSteps, type ScheduleView, type ViewsTourFacts } from "./views-tour";

const isScheduleView = (view: PageView): view is ScheduleView =>
  ["day", "week", "twoWeeks", "month"].includes(view);

export function ScheduleTour({
  orgId,
  onView,
  ...facts
}: ScheduleTourFacts &
  MarksTourFacts &
  ViewsTourFacts & {
    orgId: string;
    onView: (view: ScheduleView | null) => void;
  }) {
  return (
    <PageTour
      orgId={orgId}
      tours={{
        "schedule-tour": () => scheduleTourSteps(facts),
        "marks-tour": () => marksTourSteps(facts),
        "views-tour": () => viewsTourSteps(facts),
      }}
      onView={(view) => {
        if (view === null || isScheduleView(view)) onView(view);
      }}
    />
  );
}
