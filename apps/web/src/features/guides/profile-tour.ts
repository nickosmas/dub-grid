import type { CoachStep } from "./coach-steps";

/** Someone's own profile, one tab after another. */
export function profileTourSteps({
  isOnSchedule,
  canChangeOwnName,
}: {
  isOnSchedule: boolean;
  canChangeOwnName: boolean;
}): CoachStep[] {
  return [
    ...(canChangeOwnName
      ? []
      : [
          {
            id: "name",
            target: "profile-name-change",
            side: "bottom",
            title: "A new name needs approval",
            body: "Ask for the change here. Your current name stays until an Admin approves it.",
            view: "profile-account",
          } as const,
        ]),
    {
      id: "email",
      target: "profile-email",
      side: "bottom",
      title: "You sign in with this email",
      body: "To change it, you confirm from both your current address and the new one.",
      view: "profile-account",
    },
    ...(isOnSchedule
      ? [
          {
            id: "calendar",
            target: "profile-calendar",
            side: "top",
            title: "Your calendar app can follow your shifts",
            body: "Published changes reach it on their own. Copy the link when you create it, because it’s shown only once.",
            view: "profile-schedule",
          } as const,
        ]
      : []),
    {
      id: "alerts",
      target: "profile-alerts",
      side: "bottom",
      title: "Choose what’s worth an email",
      body: "Turning off a category here doesn’t change what happens on the schedule, only whether you’re told.",
      view: "profile-alerts",
    },
  ];
}
