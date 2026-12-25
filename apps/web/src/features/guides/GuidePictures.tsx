"use client";

import dynamic from "next/dynamic";
import type { GuideId, LessonId } from "./guides";
import type { MarkCard } from "./marks-tour";
import { useShowsShiftNames } from "./useShowsShiftNames";

export type StepPictureId = "open-shifts" | "requests" | "invite";

// The pictures are the app's own screens as markup, so they load when
// first needed. Each frame keeps its height meanwhile, and nothing moves.
const loadPictures = () => import("./pictures/GuidePicture");
const loadMarks = () => import("./pictures/MarkSamples");
const Stage = dynamic(() => loadPictures().then((m) => m.Stage), { ssr: false });
const Step = dynamic(() => loadPictures().then((m) => m.Step), { ssr: false });
const Jar = dynamic(() => import("./pictures/Shapes").then((m) => m.Jar), { ssr: false });
const Recap = dynamic(() => import("./pictures/Shapes").then((m) => m.Recap), { ssr: false });

const MarkSamples = dynamic(() => loadMarks().then((m) => m.MarkSamples), { ssr: false });

/** Fetches what Learn DubGrid shows, for a moment before someone can open it. */
export function preloadPictures() {
  // A preview is decoration: one that can't load leaves its frame empty.
  void Promise.allSettled([loadPictures(), loadMarks()]);
}

/** What each mark a step names looks like, drawn on this organization's own shifts. */
export function MarkPicture(card: MarkCard) {
  return (
    <div className="dg-guide-frame dg-guide-frame--marks" aria-hidden="true">
      <MarkSamples {...card} />
    </div>
  );
}

/** Plays what a guide is about, once each time it is chosen. */
export function GuideStage({ guide, canEdit }: { guide: GuideId; canEdit: boolean }) {
  const hasNames = useShowsShiftNames();
  if (guide === "marks-tour") {
    return (
      <div className="dg-guide-frame dg-guide-frame--stage dg-stage-marks" aria-hidden="true">
        {(["requests", "notes", "absences"] as const).map((set) => (
          <MarkSamples key={set} set={set} canEdit={canEdit} hasAreas />
        ))}
      </div>
    );
  }
  return (
    <div className="dg-guide-frame dg-guide-frame--stage" aria-hidden="true">
      <Stage key={guide} guide={guide} hasNames={hasNames} />
    </div>
  );
}

export function StepPicture({ picture }: { picture: StepPictureId }) {
  const hasNames = useShowsShiftNames();
  return (
    <div className="dg-guide-frame dg-guide-frame--step" aria-hidden="true">
      <Step picture={picture} hasNames={hasNames} />
    </div>
  );
}

/** What a lesson was about, acted out once in color and shape. */
export function RecapPicture({ lesson }: { lesson: LessonId }) {
  return (
    <div className="dg-guide-frame dg-guide-frame--shapes" aria-hidden="true">
      <Recap lesson={lesson} />
    </div>
  );
}

/** Shifts in a jar, for entering the test sandbox. */
export function SandboxPicture() {
  return (
    <div className="dg-guide-frame dg-guide-frame--shapes" aria-hidden="true">
      <Jar />
    </div>
  );
}
