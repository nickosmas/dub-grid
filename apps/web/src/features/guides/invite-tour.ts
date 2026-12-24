import type { CoachStep } from "./coach-steps";

export interface InviteTourFacts {
  /** They can invite an Admin or a Super Admin, not only a User. */
  canChooseRole: boolean;
  /** How long an invitation works, such as "3 days". */
  lifetime: string;
}

/** How inviting works, up to the moment something would be sent. */
export function inviteTourSteps({ canChooseRole, lifetime }: InviteTourFacts): CoachStep[] {
  return [
    {
      id: "add",
      view: "people",
      target: "people-add",
      side: "bottom",
      title: "Inviting starts with adding someone",
      body: "Someone already on the list can be invited from their own page instead.",
    },
    {
      id: "email",
      view: "add-staff",
      target: "add-staff-email",
      side: "bottom",
      title: "An email lets them sign in",
      body: "It’s optional. Without one, they can still be scheduled, and you can invite them later.",
    },
    {
      id: "option",
      view: "add-staff",
      target: "add-staff-email",
      side: "bottom",
      picture: "invite",
      title: "Once there’s an email, this appears",
      body: canChooseRole
        ? "Untick it to add them without inviting them. Access role is what they’ll be able to do in the app."
        : "Untick it to add them without inviting them. Everyone you invite joins as a User.",
    },
    {
      id: "send",
      view: "add-staff",
      target: "add-staff-submit",
      side: "top",
      title: "Adding them sends the invitation",
      body: `They get an email with a link to choose a password. It works for ${lifetime}.`,
    },
    {
      id: "follow",
      view: "people",
      target: "staff-row",
      maxTargets: 3,
      side: "bottom",
      title: "Follow it from their page",
      body: "Their page shows the invitation until they accept. You can resend it or revoke it there.",
    },
  ];
}
