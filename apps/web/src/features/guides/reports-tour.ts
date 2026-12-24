import type { CoachStep } from "./coach-steps";

/** Reports, for whoever can run them. A step about a filter this report doesn't have is left out. */
export function reportsTourSteps({ areasLabel }: { areasLabel: string }): CoachStep[] {
  return [
    {
      id: "report",
      target: "reports-report",
      side: "bottom",
      title: "Drafts aren’t in any report",
      body: "Hours, shifts and coverage come from the published schedule. Publish first to see your latest changes.",
    },
    {
      id: "range",
      target: "reports-range",
      side: "bottom",
      title: "Overtime looks at the whole week",
      body: "If your range starts midweek, the days before it still count toward the 40 hours.",
    },
    {
      id: "areas",
      target: "reports-areas",
      side: "bottom",
      title: "People from elsewhere count too",
      body: `Anyone who worked in the ${areasLabel} you choose is listed, with only the hours they worked there.`,
    },
    {
      id: "generate",
      target: "reports-run",
      side: "bottom",
      title: "Changing a filter clears the report",
      body: "Generate it again to see it with your new choices.",
    },
    {
      id: "export",
      target: "reports-export",
      side: "bottom",
      title: "The file keeps the order you see",
      body: "Select a column heading to sort the report before you export it.",
    },
  ];
}
