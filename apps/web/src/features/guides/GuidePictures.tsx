"use client";

import dynamic from "next/dynamic";
import type { GuideId } from "./guides";

export type StepPictureId = "period" | "rows" | "open-shifts" | "requests";

// The pictures are the app's own screens as markup, so they load when first
// shown. Each frame keeps its height meanwhile, and nothing moves.
const Stage = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Stage), {
  ssr: false,
});
const Step = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Step), { ssr: false });
const Flask = dynamic(() => import("./pictures/GuidePicture").then((m) => m.Flask), {
  ssr: false,
});

/** Plays what a guide is about, once each time it is chosen. */
export function GuideStage({ guide }: { guide: GuideId }) {
  return (
    <div className="dg-guide-frame dg-guide-frame--stage" aria-hidden="true">
      <Stage key={guide} guide={guide} />
    </div>
  );
}

export function StepPicture({ picture }: { picture: StepPictureId }) {
  return (
    <div className="dg-guide-frame dg-guide-frame--step" aria-hidden="true">
      <Step picture={picture} />
    </div>
  );
}

/** A flask holding shifts, for entering the test sandbox. */
export function SandboxPicture() {
  return (
    <div className="dg-guide-frame dg-guide-frame--sandbox" aria-hidden="true">
      <Flask />
    </div>
  );
}
