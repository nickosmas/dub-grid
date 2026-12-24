import type { CoachStep } from "./coach-steps";

export interface PersonTourFacts {
  canManage: boolean;
  /** They can change what someone is allowed to do in the app. */
  canChangeAccess: boolean;
}

/**
 * A person's page: where they stand, what is stored, and what they can do in
 * the app. Someone who can already sign in has no invitation to show.
 */
export function personTourSteps({ canManage, canChangeAccess }: PersonTourFacts): CoachStep[] {
  const steps: Array<CoachStep | false> = [
    {
      id: "status",
      target: "person-status",
      side: "bottom",
      title: "This card says where they stand",
      body: canManage
        ? "Change it when someone goes on leave, is suspended, or leaves. A change can start today or on a later date."
        : "Active people can be scheduled. A planned change shows beside it.",
    },
    {
      id: "invitation",
      target: "person-invitation",
      side: "bottom",
      title: "This is their invitation",
      body: "It shows whether they’ve been invited and when the invitation expires. You can invite them, resend it or revoke it from here.",
    },
    {
      id: "tabs",
      target: "person-tabs",
      side: "bottom",
      title: "Everything about them is in these tabs",
      body: "Account is what’s stored about them. Schedule is their shifts and hours. Requests and Activity show what they asked for and what changed.",
    },
    canManage && {
      id: "details",
      target: "person-details",
      side: "top",
      title: "Edit their details here",
      body: "What you change decides which shifts they qualify for and where they show on the schedule.",
    },
    {
      id: "access",
      target: "person-access",
      side: "top",
      title: "Access is what they can do in the app",
      body: canChangeAccess
        ? "A User sees the schedule and makes requests. An Admin has the permissions you choose. A Super Admin can do everything, billing included."
        : "A User sees the schedule and makes requests. An Admin has chosen permissions. Only a Super Admin can change this.",
    },
    {
      id: "pager",
      target: "person-pager",
      side: "bottom",
      title: "Go to the next person",
      body: "The arrows follow the order of the People list.",
    },
  ];
  return steps.filter((step) => step !== false);
}
