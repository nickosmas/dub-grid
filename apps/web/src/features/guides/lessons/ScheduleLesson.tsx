"use client";

import { useCallback, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import { Banner } from "@/components/ui/Banner";
import { recordGuideFinished } from "@/features/onboarding/client/api";
import { changeSandbox } from "@/features/test-sandbox/client";
import * as Sentry from "@/lib/sentry";
import { RecapPicture } from "../GuidePictures";
import { closeGuides, useGuideState } from "../guide-store";
import { isLesson, type LessonId } from "../guides";
import { answerRequestsLesson } from "./answer-requests";
import { autoBuildLesson } from "./auto-build";
import { changeDayLesson } from "./change-day";
import type { Lesson } from "./lesson";
import { LessonSteps } from "./LessonSteps";
import { offerShiftLesson, pickUpShiftLesson, swapShiftLesson } from "./your-shifts";

interface LessonFacts {
  canPublish: boolean;
}

const LESSONS: Record<LessonId, (facts: LessonFacts) => Lesson> = {
  "auto-build": autoBuildLesson,
  "change-day": () => changeDayLesson,
  "answer-requests": () => answerRequestsLesson,
  "offer-shift": () => offerShiftLesson,
  "swap-shift": () => swapShiftLesson,
  "pick-up-shift": () => pickUpShiftLesson,
};

/** Runs the lesson the sandbox was opened for, once its Schedule has loaded. */
export function ScheduleLesson({ orgId, ...facts }: LessonFacts & { orgId: string }) {
  const { guide } = useGuideState();
  if (!guide || !isLesson(guide)) return null;
  return <LessonRun orgId={orgId} id={guide} lesson={LESSONS[guide](facts)} />;
}

function LessonRun({ orgId, id, lesson }: { orgId: string; id: LessonId; lesson: Lesson }) {
  const [isDone, setIsDone] = useState(false);
  // One set of steps for the whole lesson, whatever the page redraws.
  const [{ steps, recap }] = useState(lesson);
  const finish = useCallback(() => {
    setIsDone(true);
    // Nothing on screen waits for this, so a failure is only reported.
    recordGuideFinished(orgId, id).catch(Sentry.captureException);
  }, [orgId, id]);

  if (!isDone) return <LessonSteps steps={steps} onDone={finish} onEnd={closeGuides} />;
  return <LessonRecap id={id} {...recap} />;
}

function LessonRecap({ id, title, lines }: Lesson["recap"] & { id: LessonId }) {
  const [isExiting, setIsExiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exit = async () => {
    setIsExiting(true);
    const problem = await changeSandbox("exit");
    if (!problem) return;
    setError(problem);
    setIsExiting(false);
  };

  if (isExiting) {
    return <BrandLoadingScreen animation="climb" revealAfterMs={0} label="Leaving sandbox" />;
  }
  return (
    <ConfirmDialog
      picture={<RecapPicture lesson={id} />}
      title={title}
      message={
        <div className="flex flex-col gap-2">
          {lines.map((line) => (
            <p key={line} className="m-0">
              {line}
            </p>
          ))}
          {error ? (
            <Banner tone="danger" role="alert">
              {error}
            </Banner>
          ) : null}
        </div>
      }
      cancelLabel="Stay in sandbox"
      confirmLabel="Exit sandbox"
      variant="info"
      onConfirm={exit}
      onCancel={closeGuides}
    />
  );
}
