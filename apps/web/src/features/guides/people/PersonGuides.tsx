"use client";

import { changeStatusLesson } from "../lessons/change-status";
import { PageLesson } from "../lessons/PageLesson";
import type { PageView } from "../coach-steps";
import { PageTour } from "../PageTour";
import { personTourSteps, type PersonTourFacts } from "../person-tour";

/** The guides that run on one person's page. */
export function PersonGuides({
  orgId,
  isSandbox,
  onView,
  ...facts
}: PersonTourFacts & {
  orgId: string;
  isSandbox: boolean;
  onView: (view: PageView | null) => void;
}) {
  return (
    <>
      <PageTour
        orgId={orgId}
        tours={{ "person-tour": () => personTourSteps(facts) }}
        onView={onView}
      />
      {isSandbox ? (
        <PageLesson orgId={orgId} lessons={{ "change-status": () => changeStatusLesson }} />
      ) : null}
    </>
  );
}
