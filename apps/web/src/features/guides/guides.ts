import type { PermissionContext } from "@dubgrid/authz";

export const GUIDE_IDS = ["schedule-tour"] as const;
export type GuideId = (typeof GUIDE_IDS)[number];

/** What is remembered as seen: every guide, and the hint on a first draft. */
export const SEEN_IDS = [...GUIDE_IDS, "first-draft"] as const;
export type SeenId = (typeof SEEN_IDS)[number];

export interface Guide {
  id: GuideId;
  title: string;
  description: string;
  /** The page it runs on. */
  path: string;
}

export interface GuideGroup {
  title: string;
  guides: Guide[];
}

/** The guides that match what someone can do; none means Learn DubGrid isn't offered. */
export function guidesFor(
  permissions: Pick<PermissionContext, "canViewSchedule" | "canEditShifts">,
): GuideGroup[] {
  if (!permissions.canViewSchedule || !permissions.canEditShifts) return [];
  return [
    {
      title: "Look around your schedule",
      guides: [
        {
          id: "schedule-tour",
          title: "Tour of the Schedule",
          description: "What everything on the page means.",
          path: "/schedule",
        },
      ],
    },
  ];
}
