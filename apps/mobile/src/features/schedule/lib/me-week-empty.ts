export interface MeWeekEmptyCopy {
  scene: "me-week-empty" | "me-week-done";
  title: string;
  body?: string;
  /** Where today falls for the scene: 7 checks every day, -1 none. */
  todayIndex: number;
}

/**
 * The empty My schedule card's words for the week on screen. A week that has
 * passed can't be waiting on a publish, and a later one isn't "this week".
 */
export function getMeWeekEmptyCopy(input: {
  weekDates: readonly string[];
  today: string;
  hasWeekItems: boolean;
}): MeWeekEmptyCopy {
  const { weekDates, today, hasWeekItems } = input;
  const first = weekDates[0];
  const last = weekDates[weekDates.length - 1];

  if (last != null && last < today) {
    return hasWeekItems
      ? { scene: "me-week-done", title: "That week is done", todayIndex: weekDates.length }
      : { scene: "me-week-empty", title: "You had no shifts that week", todayIndex: -1 };
  }
  if (first != null && first > today) {
    return {
      scene: "me-week-empty",
      title: "Nothing scheduled for you yet",
      body: "Your shifts for that week show here once they're published.",
      todayIndex: -1,
    };
  }
  return hasWeekItems
    ? {
        scene: "me-week-done",
        title: "Nothing more this week",
        todayIndex: weekDates.indexOf(today),
      }
    : {
        scene: "me-week-empty",
        title: "Nothing scheduled for you this week",
        body: "Your shifts show here once they're published.",
        todayIndex: weekDates.indexOf(today),
      };
}
