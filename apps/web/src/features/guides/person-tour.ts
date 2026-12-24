import type { CoachStep } from "./coach-steps";

export interface PersonTourFacts {
  canManage: boolean;
  /** They can change what someone is allowed to do in the app. */
  canChangeAccess: boolean;
  /** The person can sign in; before that they have an invitation and no access. */
  hasAccount: boolean;
}

const accessWords = ({ canChangeAccess, hasAccount }: PersonTourFacts) => {
  const change = canChangeAccess
    ? "An Admin has the permissions you choose. A Super Admin can do everything, billing included."
    : "An Admin has chosen permissions. Only a Super Admin can change this.";
  const where = hasAccount ? "" : " It shows here once they accept an invitation.";
  return `A User sees the schedule and makes requests. ${change}${where}`;
};

/** A person's page: where they stand, what is stored, and what they can do in the app. */
export function personTourSteps(facts: PersonTourFacts): CoachStep[] {
  const { canManage, hasAccount } = facts;
  const steps: Array<CoachStep | false> = [
    {
      id: "status",
      target: "person-status",
      side: "bottom",
      title: "You can plan time away before it starts",
      body: canManage
        ? "Set the date someone goes away, is suspended or leaves, and their status changes by itself that day."
        : "When someone has time away coming up, its dates show here first.",
    },
    !hasAccount && {
      id: "invitation",
      target: "person-invitation",
      side: "bottom",
      title: "Invitations run out",
      body: "If they miss it, resend it here. Revoke it, and the link they have stops working.",
    },
    {
      id: "tabs",
      target: "person-tabs",
      side: "bottom",
      title: "Activity shows who changed what, and when",
      body: "Schedule adds up their hours. Requests shows what they asked for and the answer.",
    },
    canManage && {
      id: "details",
      target: "person-details",
      side: "top",
      title: "These details affect the schedule",
      body: "They decide which shifts someone qualifies for and where they show on it.",
    },
    {
      id: "access",
      target: "person-access",
      side: "top",
      title: "A role decides what they can do in the app",
      body: accessWords(facts),
    },
    {
      id: "pager",
      target: "person-pager",
      side: "bottom",
      title: "Check everyone without going back",
      body: "The arrows follow the order of the People list.",
    },
  ];
  return steps.filter((step) => step !== false);
}
