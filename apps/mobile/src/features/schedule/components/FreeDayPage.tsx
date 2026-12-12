import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { holidaysOn } from "@dubgrid/domain";
import { useMemo } from "react";
import { CalmDayPage } from "../../calm-home/components/CalmDayPage";
import { useMyAway } from "../../calm-home/hooks/useMyAway";
import { freeDay } from "../../calm-home/lib/calm-day";
import { homeNeeds, workingThatDay, type HomeNeedsInput } from "../lib/home-day";
import { HomeNeedsSections, WhoIsWorkingRow } from "./HomeNeedsSections";

/** A day of yours with nothing scheduled, on a phone. */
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
      foot={(ink) => (
        <>
          <HomeNeedsSections
            linkedEmployeeId={needs.viewerId}
            needs={dayNeeds}
            now={needs.now}
            openShiftsTitle="Open shifts you can pick up"
            timeZone={needs.timeZone}
            titleColor={ink}
            todayDate={todayDate}
          />
          {people.length > 0 ? (
            <WhoIsWorkingRow
              date={date}
              people={people}
              title={date < todayDate ? "Who worked" : "Who's working"}
            />
          ) : null}
        </>
      )}
      timeZone={needs.timeZone}
    />
  );
}
