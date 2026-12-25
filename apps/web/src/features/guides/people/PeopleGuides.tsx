"use client";

import { INVITATION_LIFETIME_HOURS } from "@dubgrid/domain";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Employee } from "@/types";
import type { PageView } from "../coach-steps";
import { closeGuides, useGuideState } from "../guide-store";
import { startsOnPerson } from "../guides";
import { inviteTourSteps } from "../invite-tour";
import { addPersonLesson } from "../lessons/add-person";
import { PageLesson } from "../lessons/PageLesson";
import { PageTour } from "../PageTour";
import { peopleTourSteps } from "../people-tour";

/** The sections beside the directory, by the view that shows them. */
const SECTIONS: Partial<Record<PageView, string>> = {
  "people-requests": "requests",
  "people-recurring": "recurring-schedule",
};

interface PeopleGuidesProps {
  orgId: string;
  isSandbox: boolean;
  /** Who can be scheduled, in the list's order. */
  employees: Employee[];
  viewerId: string | null;
  /** They can invite an Admin or a Super Admin. */
  canGrantAccess: boolean;
  /** Add asks which kind of person first. */
  hasAddMenu: boolean;
  areaNoun: string;
  certificationsLabel: string;
  canViewRecurring: boolean;
  onAddOpen: (isOpen: boolean) => void;
}

/** The guides that run on the People list, and the way to those about one person. */
export function PeopleGuides({
  orgId,
  isSandbox,
  employees,
  viewerId,
  canGrantAccess,
  hasAddMenu,
  areaNoun,
  certificationsLabel,
  canViewRecurring,
  onAddOpen,
}: PeopleGuidesProps) {
  const { guide } = useGuideState();
  const router = useRouter();
  const needsPerson = guide !== null && startsOnPerson(guide);
  const others = employees.filter(
    ({ status, suspendedAt, plannedStatus, userId }) =>
      // A planned change leaves only one other status to choose.
      status === "active" &&
      !suspendedAt &&
      !plannedStatus &&
      (userId === null || userId !== viewerId),
  );
  // Someone who can sign in has the most on their page to explain.
  const person = others.find(({ userId }) => userId !== null) ?? others[0];

  useEffect(() => {
    if (!needsPerson) return;
    if (person) router.replace(`/people/${person.id}`);
    else closeGuides();
  }, [needsPerson, person, router]);

  const showView = (view: PageView | null) => {
    onAddOpen(view === "add-staff");
    const section = view ? SECTIONS[view] : undefined;
    const search = section ? `?section=${section}` : "";
    if (window.location.search !== search) router.replace(`/people${search}`);
  };

  return (
    <>
      <PageTour
        orgId={orgId}
        tours={{
          "people-tour": () => peopleTourSteps({ areaNoun, certificationsLabel, canViewRecurring }),
          "invite-tour": () =>
            inviteTourSteps({
              canChooseRole: canGrantAccess,
              lifetime: `${INVITATION_LIFETIME_HOURS / 24} days`,
            }),
        }}
        onView={showView}
      />
      {isSandbox ? (
        <PageLesson
          orgId={orgId}
          lessons={{
            "add-person": () => addPersonLesson({ hasAddMenu, areaNoun }),
          }}
        />
      ) : null}
    </>
  );
}
