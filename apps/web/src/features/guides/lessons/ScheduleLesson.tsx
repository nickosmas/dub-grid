"use client";

import { answerRequestsLesson } from "./answer-requests";
import { autoBuildLesson } from "./auto-build";
import { changeDayLesson } from "./change-day";
import { PageLesson } from "./PageLesson";
import { offerShiftLesson, pickUpShiftLesson, swapShiftLesson } from "./your-shifts";

export function ScheduleLesson({ orgId, canPublish }: { orgId: string; canPublish: boolean }) {
  return (
    <PageLesson
      orgId={orgId}
      lessons={{
        "auto-build": () => autoBuildLesson({ canPublish }),
        "change-day": () => changeDayLesson,
        "answer-requests": () => answerRequestsLesson,
        "offer-shift": () => offerShiftLesson,
        "swap-shift": () => swapShiftLesson,
        "pick-up-shift": () => pickUpShiftLesson,
      }}
    />
  );
}
