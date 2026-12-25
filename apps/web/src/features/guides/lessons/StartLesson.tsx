"use client";

import { useState } from "react";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import ConfirmDialog from "@/components/ConfirmDialog";
import CreateSandboxDialog from "@/components/test-sandbox/CreateSandboxDialog";
import { Banner } from "@/components/ui/Banner";
import { changeSandbox } from "@/features/test-sandbox/client";
import { closeGuides } from "../guide-store";
import type { LessonId } from "../guides";

interface StartLessonProps {
  lesson: LessonId;
  orgId: string | null;
  isInSandbox: boolean;
  /** They have opened a sandbox before, so it needs no introduction. */
  knowsSandbox: boolean;
}

/** Opens the sandbox a lesson runs in, or starts the one already open over. */
export function StartLesson({ lesson, orgId, isInSandbox, knowsSandbox }: StartLessonProps) {
  if (isInSandbox) return <StartOver lesson={lesson} />;
  return (
    <CreateSandboxDialog
      lesson={lesson}
      orgId={orgId}
      enterNow={knowsSandbox}
      onClose={closeGuides}
    />
  );
}

/** A lesson needs the schedule it was written for, not one already changed. */
function StartOver({ lesson }: { lesson: LessonId }) {
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setIsStarting(true);
    setError(null);
    const problem = await changeSandbox("reset", lesson);
    if (!problem) return;
    setError(problem);
    setIsStarting(false);
  };

  if (isStarting) {
    return <BrandLoadingScreen animation="climb" revealAfterMs={0} label="Starting the lesson" />;
  }
  return (
    <ConfirmDialog
      title="Start this lesson fresh?"
      message={
        <>
          <p className="m-0">
            Every lesson starts with a new practice schedule. Your changes in this one are
            discarded.
          </p>
          {error ? (
            <Banner tone="danger" role="alert" className="mt-2">
              {error}
            </Banner>
          ) : null}
        </>
      }
      confirmLabel="Start lesson"
      cancelLabel="Cancel"
      variant="info"
      onConfirm={start}
      onCancel={closeGuides}
    />
  );
}
