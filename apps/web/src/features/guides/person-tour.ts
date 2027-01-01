import type { CoachStep } from "./coach-steps";

export interface PersonTourFacts {
  canManage: boolean;
  /** They can change what someone is allowed to do in the app. */
  canChangeAccess: boolean;
  /** The person can sign in; before that they have an invitation and no access. */
  hasAccount: boolean;
  isScheduled: boolean;
  hasRequests: boolean;
  hasActivity: boolean;
}

const accessWords = ({ canChangeAccess, hasAccount }: PersonTourFacts) => {
  const change = canChangeAccess
    ? "An Admin has the permissions you choose. A Super Admin can do everything, including billing."
    : "An Admin has extra permissions. Only a Super Admin can change this.";
  const where = hasAccount ? "" : " It shows here once they accept an invitation.";
  return `An access role controls what someone can do in the app. A User can view the schedule and make requests. ${change}${where}`;
};

/** A person's page from top to bottom, one tab after another. */
export function personTourSteps(facts: PersonTourFacts): CoachStep[] {
  const { canManage, hasAccount, hasRequests, hasActivity, isScheduled } = facts;
  const steps: Array<CoachStep | false> = [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Staff profile",
      body: "Everything stored about one person is on this page: their status, details, shifts, requests and history.",
    },
    {
      id: "pager",
      target: "person-pager",
      side: "bottom",
      title: "Move between staff",
      body: "Use these arrows to go to the previous or next person without returning to the staff list. They follow the same order as the list.",
    },
    {
      id: "status",
      target: "person-status",
      side: "bottom",
      title: "Staff status",
      body: canManage
        ? "Status controls whether someone can be scheduled and whether they can sign in. You can mark them away, suspended or offboarded, either now or from a date you choose."
        : "Status controls whether someone can be scheduled and whether they can sign in. If they have time away coming up, the dates appear here.",
    },
    !hasAccount && {
      id: "invitation",
      target: "person-invitation",
      side: "bottom",
      title: "App invitation",
      body: "This card is about this person’s access to the app. Send them an invitation here, or check on one you’ve already sent. You can resend it if it has expired, or revoke it so the link stops working.",
    },
    isScheduled && {
      id: "figures",
      target: "person-figures",
      side: "bottom",
      title: "At a glance",
      body: "These cards show the person’s next shift, then their hours and absences for the current month. They stay here on every tab and always show the current month, whatever period you choose below.",
    },
    {
      id: "tabs",
      target: "",
      finds: { mark: '[data-tour="person-tabs"] [role="tablist"]' },
      side: "bottom",
      title: "Tabs",
      body: "The rest of the page is organized into tabs. We’ll open each one.",
    },
    canManage && {
      id: "details",
      view: "person-account",
      target: "person-details",
      side: "top",
      title: "Staff details",
      body: "These are the person’s contact and work details. They determine which jobs the person qualifies for and where they appear on the schedule, so keep them up to date.",
    },
    {
      id: "access",
      view: "person-account",
      target: "person-access",
      side: "top",
      title: "Access role",
      body: accessWords(facts),
    },
    isScheduled && {
      id: "period",
      view: "person-schedule",
      target: "",
      finds: { mark: '[role="group"][aria-label="Period"]' },
      side: "bottom",
      title: "Period",
      body: "The Schedule and Activity tabs show one period at a time, as do past requests. Use the arrows to move back or forward, or choose your own dates.",
    },
    isScheduled && {
      id: "schedule",
      view: "person-schedule",
      target: "",
      finds: { mark: "#person-panel-schedule" },
      side: "top",
      title: "Schedule tab",
      body: "This tab shows the person’s published shifts, hours and absences for the period, along with any shifts that repeat for them each week.",
    },
    hasRequests && {
      id: "requests",
      view: "person-requests",
      target: "",
      finds: { mark: "#person-panel-requests" },
      side: "top",
      title: "Requests tab",
      body: "This tab starts with the requests still waiting, whenever they were made. Below them are the past ones for the period you choose, and what was decided for each. Click a request to see who asked, who answered and when.",
    },
    hasActivity && {
      id: "activity",
      view: "person-activity",
      target: "",
      finds: { mark: "#person-panel-activity" },
      side: "top",
      title: "Activity tab",
      body: "This tab is the history of changes to this person’s record and schedule, with who made each change and when.",
    },
  ];
  return steps.filter((step) => step !== false);
}
