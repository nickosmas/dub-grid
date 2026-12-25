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
      title: "Add and invite someone",
      body: "You can add a new staff member and invite them to the app at the same time, starting with this button. If someone is already on your list, open their page and invite them from there.",
    },
    {
      id: "email",
      view: "add-staff",
      target: "add-staff-email",
      side: "bottom",
      title: "Email address",
      body: "The invitation is sent to this address, and it becomes the email for their account. It’s optional. You can add and schedule someone without an email, then invite them later.",
    },
    {
      id: "option",
      view: "add-staff",
      target: "add-staff-email",
      side: "bottom",
      picture: "invite",
      title: "Invite to the app",
      body: canChooseRole
        ? "This option appears once you enter an email. Leave it checked to send an invitation, or uncheck it to only add the person. The access role sets what they’ll be able to do in the app."
        : "This option appears once you enter an email. Leave it checked to send an invitation, or uncheck it to only add the person. They’ll join as a User, who can view the schedule and make requests.",
    },
    {
      id: "send",
      view: "add-staff",
      target: "add-staff-submit",
      side: "top",
      title: "Send the invitation",
      body: `This button adds the person and sends their invitation. The email has a link for joining the app and choosing a password. The link works for ${lifetime}.`,
    },
    {
      id: "follow",
      view: "people",
      target: "staff-row",
      maxTargets: 3,
      side: "bottom",
      title: "Follow up on an invitation",
      body: "Until someone joins, their invitation appears on their page. Click their name to open it. From there you can resend an invitation that expired, or revoke one you don’t want used.",
    },
  ];
}
