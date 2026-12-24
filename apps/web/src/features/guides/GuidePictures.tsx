"use client";

import dynamic from "next/dynamic";
import type { GuideId, LessonId } from "./guides";
import type { MarkCard } from "./marks-tour";
import { useShowsShiftNames } from "./useShowsShiftNames";

export type StepPictureId = "period" | "rows" | "open-shifts" | "requests" | "invite";

// The pictures are the app's own screens as markup, so they load when first
// shown. Each frame keeps its height meanwhile, and nothing moves.
const Stage = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Stage), {
  ssr: false,
});
const Step = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Step), { ssr: false });
const Flask = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Flask), {
  ssr: false,
});

const Recap = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Recap), {
  ssr: false,
});

const MarkSamples = dynamic(() => import("./pictures/MarkSamples").then((m) => m.MarkSamples), {
  ssr: false,
});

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

/** How a lesson left things, checked off. */
export function RecapPicture({ lesson }: { lesson: LessonId }) {
  const hasNames = useShowsShiftNames();
  return (
    <div className="dg-guide-frame dg-guide-frame--recap" aria-hidden="true">
      <Recap lesson={lesson} hasNames={hasNames} />
    </div>
  );
}

/** A flask holding shifts, for entering the test sandbox. */
export function SandboxPicture() {
  const hasNames = useShowsShiftNames();
  return (
    <div className="dg-guide-frame dg-guide-frame--sandbox" aria-hidden="true">
      <Flask hasNames={hasNames} />
    </div>
  );
}
