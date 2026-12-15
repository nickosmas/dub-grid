import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn } from "@dubgrid/domain";
import { router } from "expo-router";
import { useMemo } from "react";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import { CalmPill } from "../../calm-home/components/CalmPill";
import { useMyAway } from "../../calm-home/hooks/useMyAway";
import { freeDay } from "../../calm-home/lib/calm-day";
import { homeNeeds, workingThatDay, type HomeNeedsInput } from "../lib/home-day";
import { HomeNeedsSections, WorkingFaces } from "./HomeNeedsSections";

/**
 * A day of yours with nothing scheduled, on a phone: the calm page, what needs
 * you under its words, and who worked or is working as the pill at its foot,
 * where Home has the next shift's (owner, 2026-12-15).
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
      top={(ink) => (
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
      foot={(tone) =>
        people.length > 0 ? (
          <CalmPill
            accessory={<WorkingFaces people={people} />}
            detail={`${people.length} ${people.length === 1 ? "person" : "people"}`}
            label={date < todayDate ? "Who worked" : "Who's working"}
            tone={tone}
            onPress={() => router.push({ pathname: "/(tabs)/team", params: { date } })}
          />
        ) : null
      }
      timeZone={needs.timeZone}
    />
  );
}
