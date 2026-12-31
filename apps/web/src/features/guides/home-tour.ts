import type { CoachStep } from "./coach-steps";

export interface HomeTourFacts {
  /** They approve requests; without it, only teammates' questions wait for them. */
  canApprove: boolean;
  /** A manager approves pickups and swaps here. */
  approvalRequired: boolean;
}

/** What claiming an open shift does, by the organization's own rule. */
export const claimWords = (approvalRequired: boolean) =>
  approvalRequired
    ? "Claim one to ask for it, and it’s added to your schedule once your claim is approved."
    : "Claim one and it’s added to your schedule right away, unless a manager needs to approve it.";

/** The Dashboard from top to bottom, then the header, for anyone. A step about something that isn't there now is left out. */
export function homeTourSteps({ canApprove, approvalRequired }: HomeTourFacts): CoachStep[] {
  return [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Dashboard",
      body: canApprove
        ? "The Dashboard is your home page. It brings together what matters today: your own shifts, requests that need your answer, and how your team’s schedule looks."
        : "The Dashboard is your home page. It brings together what matters today: your shifts, your requests and any changes to your schedule.",
    },
    {
      id: "needs-you",
      target: canApprove ? "team-needs-you" : "home-needs-you",
      side: "bottom",
      title: "Needs you",
      body: canApprove
        ? "When staff ask to pick up, swap or call off a shift, their request appears here until it’s answered. You can answer it without leaving the Dashboard. Approving a shift request updates the published schedule right away."
        : approvalRequired
          ? "When a teammate asks you to swap or take a shift, their request appears here. If you accept, it still needs approval, and your shifts stay the same until then."
          : "When a teammate asks you to swap or take a shift, their request appears here. If you accept, the change goes on the schedule right away, unless a manager needs to approve it.",
    },
    {
      id: "changes",
      target: "home-changes",
      side: "bottom",
      title: "Schedule changes",
      body: "This notice appears when a change to your shifts is published. Open it to compare each day before and after the change. Once you’ve opened it, the notice goes away.",
    },
    {
      id: "empty",
      target: "home-empty",
      finds: { mark: '[data-testid="user-dashboard-empty-schedule"] p', within: "div" },
      side: "bottom",
      title: "Your schedule",
      body: "Once your shifts are published, they appear here with your hours for the period. Nothing is scheduled for you right now.",
    },
    {
      id: "week",
      target: "home-week",
      side: "right",
      title: "Your schedule",
      body: "This shows your published shifts and how many hours they add up to. Use the arrows to move between dates, and click a day to see its details.",
    },
    {
      id: "shift",
      target: "home-shift",
      side: "left",
      title: "Shift details",
      body: "This shows the time, job and area of your shift, and who you’re working with. If you’ve asked to change the shift, you can follow or cancel your request here.",
    },
    {
      id: "no-shift",
      target: "home-no-shift",
      side: "left",
      title: "Your day",
      body: "This shows what’s on your schedule for the day. You don’t have a shift on this one, so you see your absence or when you work next. On days you work, your shift details appear here.",
    },
    {
      id: "open-shifts",
      target: "home-open-shifts",
      side: "top",
      title: "Open shifts",
      body: `An open shift is one that still needs someone. The ones listed here are shifts you can work. ${claimWords(approvalRequired)}`,
    },
    {
      id: "your-requests",
      target: "home-your-requests",
      side: "top",
      title: "Your requests",
      body: "These are the requests you’ve made that are still waiting. You can see who needs to answer each one, and cancel it if your plans change.",
    },
    {
      id: "team-coverage",
      target: "team-coverage",
      side: "bottom",
      title: "Team coverage",
      body: "Coverage compares how many people are scheduled with how many each shift needs, so you can see where you’re short. It uses the published schedule, so changes you haven’t published aren’t included.",
    },
    {
      id: "team-short",
      target: "team-short",
      side: "top",
      title: "Short shifts",
      body: "These are the upcoming shifts that still need staff, starting with the soonest. Use this list to decide which gaps to fill first.",
    },
    {
      id: "team-hours",
      target: "team-hours",
      side: "top",
      title: "Team hours",
      body: "This shows how many hours each person is scheduled to work. Overtime, too many days in a row and short rest between shifts are pointed out, so you can fix them ahead of time.",
    },
    {
      id: "alerts",
      target: "alerts-bell",
      side: "bottom",
      title: "Alerts",
      body: "Alerts tell you when something happens that affects you, such as a change to your schedule or an answer to a request. Click the bell to read them. The number shows how many are new.",
    },
    {
      id: "menu",
      target: "",
      finds: { mark: '[aria-label="Account menu"]' },
      side: "bottom",
      title: "Account menu",
      body: "Open this menu to go to your profile, or to sign out. Learn DubGrid is here too, so you can come back to these tours at any time.",
    },
  ];
}
