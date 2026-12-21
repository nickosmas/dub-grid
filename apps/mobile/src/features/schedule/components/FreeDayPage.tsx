import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn } from "@dubgrid/domain";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useMemo } from "react";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import {
  CALM_PILL_FACE_SIZE,
  CALM_PILL_ICON_SIZE,
  CalmPill,
} from "../../calm-home/components/CalmPill";
import { useMyAway } from "../../calm-home/hooks/useMyAway";
import { freeDay } from "../../calm-home/lib/calm-day";
import { homeNeeds, workingThatDay, type HomeNeedsInput } from "../lib/home-day";
import { AvatarStack } from "../../../shared/components/AvatarStack";
import { HomeNeedsSections, workingStackPeople } from "./HomeNeedsSections";

/**
 * A day of yours with nothing scheduled, on a phone. Who worked or is working
 * is the see-through pill at its foot, just above the tab bar, as Home's next
 * shift is (owner, 2026-12-15).
 */
export function FreeDayPage({
  date,
  todayDate,
  weekEntries,
  teamEntries,
  needs,
}: {
  date: string;
  todayDate: string;
  /** Your own week, then the team's. */
  weekEntries: readonly MobileScheduleEntry[];
  teamEntries: MobileScheduleEntry[];
  needs: HomeNeedsInput;
}) {
  const away = useMyAway({ enabled: true });
  const dayNeeds = useMemo(() => homeNeeds(needs, date, date), [needs, date]);
  const people = workingThatDay(teamEntries, date, needs.viewerId ?? undefined);
  const label = date < todayDate ? "Who worked" : "Who's working";
  const day = freeDay({
    date,
    todayDate,
    isPublished: weekEntries.length + teamEntries.length > 0,
    away,
    holiday: date >= todayDate ? (holidaysOn(date, needs.timeZone)[0] ?? null) : null,
  });
  return (
    <CalmDayPage
      inTabs
      date={date}
      day={day}
      foot={(ink) => (
        <HomeNeedsSections
          linkedEmployeeId={needs.viewerId}
          needs={dayNeeds}
          now={needs.now}
          openShiftsTitle="Open shifts you can pick up"
          timeZone={needs.timeZone}
          titleColor={ink}
          todayDate={todayDate}
        />
      )}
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
            icon={(color) => (
              <Ionicons color={color} name="people-outline" size={CALM_PILL_ICON_SIZE} />
            )}
            label={label}
            tone={tone}
            onPress={() => router.push({ pathname: "/(tabs)/team", params: { date } })}
          />
        ) : null
      }
      timeZone={needs.timeZone}
    />
  );
}
