"use client";

import { changeStatusLesson } from "../lessons/change-status";
import { PageLesson } from "../lessons/PageLesson";
import { PageTour } from "../PageTour";
import { personTourSteps, type PersonTourFacts } from "../person-tour";

/** The guides that run on one person's page. */
export function PersonGuides({
  orgId,
  isSandbox,
  ...facts
}: PersonTourFacts & { orgId: string; isSandbox: boolean }) {
  return (
    <>
      <PageTour orgId={orgId} tours={{ "person-tour": () => personTourSteps(facts) }} />
      {isSandbox ? (
        <PageLesson orgId={orgId} lessons={{ "change-status": () => changeStatusLesson }} />
      ) : null}
    </>
  );
}
