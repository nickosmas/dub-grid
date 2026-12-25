import type { CoachStep } from "./coach-steps";

/** Reports, for whoever can run them. A step about a filter this report doesn't have is left out. */
export function reportsTourSteps({ areasLabel }: { areasLabel: string }): CoachStep[] {
  return [
    {
      id: "intro",
      target: "",
      isAlwaysShown: true,
      side: "bottom",
      title: "Reports",
      body: "Reports turn your published schedule into information you can review, share or save, such as hours worked, staffing and absences. You choose what to include, then generate the report.",
    },
    {
      id: "report",
      target: "reports-report",
      side: "bottom",
      title: "Report type",
      body: "Each report answers a different question. For example, Staff hours shows how much each person works, and Coverage shows where you’re short. Start by choosing the one you need.",
    },
    {
      id: "range",
      target: "reports-range",
      side: "bottom",
      title: "Date range",
      body: "The range sets which dates your report covers. Pick a ready-made one, such as the current week, your pay period or this month, or choose Custom to set your own start and end dates.",
    },
    {
      id: "areas",
      target: "reports-areas",
      side: "bottom",
      title: `Filter by ${areasLabel}`,
      body: `A report covers all your ${areasLabel} unless you choose some here. Select the ones you want to look at, and the report shows only the work done there.`,
    },
    {
      id: "people",
      target: "reports-people",
      side: "bottom",
      title: "Filter by people",
      body: "A report covers everyone unless you choose people here. Select one person or several to see only their information.",
    },
    {
      id: "shifts",
      target: "reports-shifts",
      side: "bottom",
      title: "Filter by shift category",
      body: "A report covers every kind of shift unless you choose some here. Select one, such as your night shifts, to see only the work done on it.",
    },
    {
      id: "jobs",
      target: "reports-jobs",
      side: "bottom",
      title: "Filter by job",
      body: "A job is the work someone does during a shift. Select one or more to see only the shifts where people did that work.",
    },
    {
      id: "notes",
      target: "reports-notes",
      side: "bottom",
      title: "Filter by schedule note",
      body: "Schedule notes are the labels added to shifts. Select one to see only the shifts that carry it.",
    },
    {
      id: "generate",
      target: "reports-run",
      side: "bottom",
      title: "Generate the report",
      body: "Your report is created when you click this button, and it appears below. If you change the report, range or filters later, generate it again to update the results.",
    },
    {
      id: "export",
      target: "reports-export",
      side: "bottom",
      title: "Export",
      body: "Export saves your report as a file. Choose PDF for a copy to print or share, or CSV to work with the numbers in a spreadsheet. You can export once you’ve generated a report.",
    },
  ];
}
