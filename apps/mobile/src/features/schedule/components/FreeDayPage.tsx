import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn } from "@dubgrid/domain";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import {
  CALM_PILL_FACE_SIZE,
  CALM_PILL_ICON_SIZE,
  CalmPill,
} from "../../calm-home/components/CalmPill";
import { useMyAway } from "../../calm-home/hooks/useMyAway";
import { freeDay, type CalmDay } from "../../calm-home/lib/calm-day";
import type { CalmPillTone } from "../../calm-home/lib/scene";
import { workingThatDay } from "../lib/home-day";
import { AvatarStack } from "../../../shared/components/AvatarStack";
import { workingStackPeople } from "./WhoIsWorkingRow";
import { AppIcon } from "../../../shared/components/AppIcon";

type FreeDayInput = {
  date: string;
  todayDate: string;
  /** Your own week, then the team's. */
  weekEntries: readonly MobileScheduleEntry[];
  teamEntries: readonly MobileScheduleEntry[];
  timeZone: string | null | undefined;
};

/** What a day of yours with nothing scheduled says, and the place it shows. */
export function useFreeDay({
  date,
  todayDate,
  weekEntries,
  teamEntries,
  timeZone,
}: FreeDayInput): CalmDay {
  const away = useMyAway({ enabled: true });
  return freeDay({
    date,
    todayDate,
    isPublished: weekEntries.length + teamEntries.length > 0,
    away,
    holiday: date >= todayDate ? (holidaysOn(date, timeZone)[0] ?? null) : null,
  });
}

/** Who worked or is working that day, as the see-through pill at the foot; nothing when nobody does. */
export function freeDayPill({
  date,
  todayDate,
  teamEntries,
  viewerId,
}: {
  date: string;
  todayDate: string;
  teamEntries: readonly MobileScheduleEntry[];
  viewerId: string | null;
}): (tone: CalmPillTone) => ReactNode {
  const people = workingThatDay([...teamEntries], date, viewerId ?? undefined);
  const label = date < todayDate ? "Who worked" : "Who's working";
  return (tone) =>
    people.length > 0 ? (
      <CalmPill
        accessibilityLabel={`${label}, ${people.length} ${people.length === 1 ? "person" : "people"}`}
        accessory={
          <AvatarStack
            countColor={tone.primary}
            people={workingStackPeople(people)}
            size={CALM_PILL_FACE_SIZE}
            total={people.length}
          />
        }
        icon={(color) => <AppIcon color={color} name="people" size={CALM_PILL_ICON_SIZE} />}
        label={label}
        tone={tone}
        onPress={() => router.push({ pathname: "/(tabs)/team", params: { date } })}
      />
    ) : null;
}

/**
 * A day of yours with nothing scheduled, on a phone. Who worked or is working
 * is the see-through pill at its foot, just above the tab bar, as Home's next
 * shift is (owner, 2026-12-15). With `footOnly`, open on the iPhone Duo, Home
 * itself wears the day's picture and words, and the pane keeps just the pill.
 */
export function FreeDayPage({
  viewerId,
  footOnly,
  ...input
}: FreeDayInput & {
  viewerId: string | null;
  footOnly?: CalmPillTone;
}) {
  const day = useFreeDay(input);
  return (
    <CalmDayPage
      footOnly={footOnly}
      inTabs
      date={input.date}
      day={day}
      pill={freeDayPill({ ...input, viewerId })}
      timeZone={input.timeZone}
    />
  );
}
