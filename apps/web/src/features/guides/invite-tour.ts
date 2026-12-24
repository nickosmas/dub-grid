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
      title: "Anyone on the list can be invited too",
      body: "Do that from their own page. For someone new, start here with Add.",
    },
    {
      id: "email",
      view: "add-staff",
      target: "add-staff-email",
      side: "bottom",
      title: "No email, no invitation",
      body: "They can still be scheduled without one, and you can invite them later.",
    },
    {
      id: "option",
      view: "add-staff",
      target: "add-staff-email",
      side: "bottom",
      picture: "invite",
      title: "You can add them now and invite them later",
      body: canChooseRole
        ? "This appears once you type an email. Untick it and nothing is sent. Access role is what they’ll be able to do in the app."
        : "This appears once you type an email. Untick it and nothing is sent. Everyone you invite joins as a User.",
    },
    {
      id: "send",
      view: "add-staff",
      target: "add-staff-submit",
      side: "top",
      title: `The invitation works for ${lifetime}`,
      body: "It goes out as you add them. They choose a password from the link in it.",
    },
    {
      id: "follow",
      view: "people",
      target: "staff-row",
      maxTargets: 3,
      side: "bottom",
      title: "Check here if someone hasn’t joined",
      body: "Their page shows the invitation until they accept. You can resend it or revoke it there.",
    },
  ];
}
