"use client";

import { INVITATION_LIFETIME_HOURS } from "@dubgrid/domain";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Employee } from "@/types";
import { closeGuides, useGuideState } from "../guide-store";
import { startsOnPerson } from "../guides";
import { inviteTourSteps } from "../invite-tour";
import { addPersonLesson } from "../lessons/add-person";
import { PageLesson } from "../lessons/PageLesson";
import { PageTour } from "../PageTour";
import { peopleTourSteps } from "../people-tour";

interface PeopleGuidesProps {
  orgId: string;
  isSandbox: boolean;
  /** Who can be scheduled, in the list's order. */
  employees: Employee[];
  viewerId: string | null;
  canManage: boolean;
  canViewDetails: boolean;
  /** They can invite an Admin or a Super Admin. */
  canGrantAccess: boolean;
  /** Add asks which kind of person first. */
  hasAddMenu: boolean;
  areaNoun: string;
  onAddOpen: (isOpen: boolean) => void;
}

/** The guides that run on the People list, and the way to those about one person. */
export function PeopleGuides({
  orgId,
  isSandbox,
  employees,
  viewerId,
  canManage,
  canViewDetails,
  canGrantAccess,
  hasAddMenu,
  areaNoun,
  onAddOpen,
}: PeopleGuidesProps) {
  const { guide } = useGuideState();
  const router = useRouter();
  const needsPerson = guide !== null && startsOnPerson(guide);
  const person = employees.find(
    ({ status, suspendedAt, userId }) =>
      status === "active" && !suspendedAt && (userId === null || userId !== viewerId),
  );

  useEffect(() => {
    if (!needsPerson) return;
    if (person) router.replace(`/people/${person.id}`);
    else closeGuides();
  }, [needsPerson, person, router]);

  return (
    <>
      <PageTour
        orgId={orgId}
        tours={{
          "people-tour": () => peopleTourSteps({ canManage, canViewDetails, areaNoun }),
          "invite-tour": () =>
            inviteTourSteps({
              canChooseRole: canGrantAccess,
              lifetime: `${INVITATION_LIFETIME_HOURS / 24} days`,
            }),
        }}
        onView={(view) => onAddOpen(view === "add-staff")}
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
