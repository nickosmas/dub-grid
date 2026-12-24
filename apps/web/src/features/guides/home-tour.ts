import type { CoachStep } from "./coach-steps";

export interface HomeTourFacts {
  /** They approve requests; without it, only teammates' questions wait for them. */
  canApprove: boolean;
}

/** The Dashboard, for anyone. A step about something that isn't there now is left out. */
export function homeTourSteps({ canApprove }: HomeTourFacts): CoachStep[] {
  return [
    {
      id: "empty",
      target: "home-empty",
      finds: { mark: '[data-testid="user-dashboard-empty-schedule"] p', within: "div" },
      side: "bottom",
      title: "Your shifts aren’t all that shows here",
      body: "Open shifts you can claim, requests waiting for your answer and changes to your schedule appear when there are any.",
    },
    {
      id: "changes",
      target: "home-changes",
      side: "bottom",
      title: "This shows only after your shifts change",
      body: "Open it to see each day before and after. Then it’s gone, on your phone too.",
    },
    {
      id: "needs-you",
      target: canApprove ? "team-needs-you" : "home-needs-you",
      side: "bottom",
      title: "You can answer without opening the Schedule",
      body: canApprove
        ? "Approving updates the published schedule right away."
        : "Accepting a teammate’s request sends it for approval. Your shifts stay the same until then.",
    },
    {
      id: "week",
      target: "home-week",
      side: "right",
      title: "Your hours count only published shifts",
      body: "Choose a day ahead to see its shift. Days that have passed are on the Schedule.",
    },
    {
      id: "shift",
      target: "home-shift",
      side: "left",
      title: "When this shift ends, your next one shows",
      body: "If you’ve asked to change it, you can cancel the request here until it’s answered.",
    },
    {
      id: "open-shifts",
      target: "home-open-shifts",
      side: "top",
      title: "Only shifts you can work are listed",
      body: "Claiming one asks for it. It’s yours once the claim is approved.",
    },
    {
      id: "team-coverage",
      target: "team-coverage",
      side: "bottom",
      title: "Your team’s numbers leave out drafts",
      body: "Coverage and hours count only what’s published. Publish to see your latest changes here.",
    },
    {
      id: "team-hours",
      target: "team-hours",
      side: "top",
      title: "This warns you while you can still fix it",
      body: "Overtime, too many days in a row and short rest are listed until the day has passed.",
    },
    {
      id: "alerts",
      target: "alerts-bell",
      side: "bottom",
      title: "The number is what’s new since you last looked",
      body: "Opening your alerts clears it. They’re kept for 180 days.",
    },
  ];
}
