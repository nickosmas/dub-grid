import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn } from "@dubgrid/domain";
import { router } from "expo-router";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import {
  CALM_PILL_FACE_SIZE,
  CALM_PILL_ICON_SIZE,
  CalmPill,
} from "../../calm-home/components/CalmPill";
import { useMyAway } from "../../calm-home/hooks/useMyAway";
import { freeDay } from "../../calm-home/lib/calm-day";
import { workingThatDay } from "../lib/home-day";
import { AvatarStack } from "../../../shared/components/AvatarStack";
import { workingStackPeople } from "./WhoIsWorkingRow";
import { AppIcon } from "../../../shared/components/AppIcon";

/**
 * A day of yours with nothing scheduled, on a phone, or `embedded` in the open
 * iPhone Duo's day pane (owner, 2026-12-22). Who worked or is working is the
 * see-through pill at its foot, just above the tab bar, as Home's next shift
 * is (owner, 2026-12-15).
 */
export function FreeDayPage({
  date,
  todayDate,
  weekEntries,
  teamEntries,
  viewerId,
  timeZone,
  embedded = false,
}: {
  date: string;
  todayDate: string;
  /** Your own week, then the team's. */
  weekEntries: readonly MobileScheduleEntry[];
  teamEntries: MobileScheduleEntry[];
  viewerId: string | null;
  timeZone: string | null | undefined;
  embedded?: boolean;
}) {
  const away = useMyAway({ enabled: true });
  const people = workingThatDay(teamEntries, date, viewerId ?? undefined);
  const label = date < todayDate ? "Who worked" : "Who's working";
  const day = freeDay({
    date,
    todayDate,
    isPublished: weekEntries.length + teamEntries.length > 0,
    away,
    holiday: date >= todayDate ? (holidaysOn(date, timeZone)[0] ?? null) : null,
  });
  return (
    <CalmDayPage
      embedded={embedded}
      inTabs
      date={date}
      day={day}
      pill={(tone) =>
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
        ) : null
      }
      timeZone={timeZone}
    />
  );
}
