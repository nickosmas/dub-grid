"use client";

import { answerRequestsLesson } from "./answer-requests";
import { autoBuildLesson } from "./auto-build";
import { changeDayLesson } from "./change-day";
import { correctDayLesson } from "./correct-day";
import { PageLesson } from "./PageLesson";
import { publishChangesLesson } from "./publish-changes";
import { offerShiftLesson, pickUpShiftLesson, swapShiftLesson } from "./your-shifts";

export function ScheduleLesson({
  orgId,
  canPublish,
  isPhone,
}: {
  orgId: string;
  canPublish: boolean;
  isPhone: boolean;
}) {
  return (
    <PageLesson
      orgId={orgId}
      lessons={{
        "auto-build": () => autoBuildLesson({ canPublish }),
        "change-day": () => changeDayLesson,
        "publish-changes": () => publishChangesLesson({ isPhone }),
        "correct-day": () => correctDayLesson,
        "answer-requests": () => answerRequestsLesson,
        "offer-shift": () => offerShiftLesson,
        "swap-shift": () => swapShiftLesson,
        "pick-up-shift": () => pickUpShiftLesson,
      }}
    />
  );
}
