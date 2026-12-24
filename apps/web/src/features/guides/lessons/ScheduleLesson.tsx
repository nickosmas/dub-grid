"use client";

import { answerRequestsLesson } from "./answer-requests";
import { autoBuildLesson } from "./auto-build";
import { changeDayLesson } from "./change-day";
import { correctDayLesson } from "./correct-day";
import { PageLesson } from "./PageLesson";
import { publishChangesLesson } from "./publish-changes";
import { copyShiftLesson } from "./copy-shift";
import { fillDayLesson } from "./fill-day";
import { fillWeekLesson } from "./fill-week";
import {
  answerTeammateLesson,
  callOffLesson,
  offerShiftLesson,
  pickUpShiftLesson,
  swapShiftLesson,
} from "./your-shifts";

export function ScheduleLesson({
  orgId,
  canPublish,
  canAddNotes,
  isPhone,
}: {
  orgId: string;
  canPublish: boolean;
  canAddNotes: boolean;
  isPhone: boolean;
}) {
  return (
    <PageLesson
      orgId={orgId}
      lessons={{
        "auto-build": () => autoBuildLesson({ canPublish }),
        "change-day": () => changeDayLesson,
        "fill-day": () => fillDayLesson({ canAddNotes }),
        "copy-shift": () => copyShiftLesson,
        "fill-week": () => fillWeekLesson,
        "publish-changes": () => publishChangesLesson({ isPhone }),
        "correct-day": () => correctDayLesson,
        "answer-requests": () => answerRequestsLesson,
        "offer-shift": () => offerShiftLesson,
        "swap-shift": () => swapShiftLesson,
        "pick-up-shift": () => pickUpShiftLesson,
        "call-off": () => callOffLesson,
        "answer-teammate": () => answerTeammateLesson,
      }}
    />
  );
}
