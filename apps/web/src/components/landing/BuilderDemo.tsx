"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { AutoplayDemo } from "./AutoplayDemo";
import { DEMO_STEPS } from "./demo-autoplay";
import { LandingPicture } from "./LandingPicture";
import { useIsStill } from "./use-is-still";

type Stage = "idle" | "plan" | "ready" | "built" | "draft" | "review" | "pub";
type BuilderStages = { frames: string[]; html: string };

const PLANNING_FRAME_MS = 190;

const ANNOUNCEMENTS: Record<Stage, string> = {
  idle: "Back to an empty schedule.",
  plan: "Building the schedule.",
  ready: "A schedule is ready to review.",
  built: "Added to the draft.",
  draft: "The schedule is filled. Publish when you're ready.",
  review: "Check the changes, then publish.",
  pub: "Schedule published.",
};

function isStage(value: string | undefined): value is Stage {
  return value !== undefined && value in ANNOUNCEMENTS;
}

/**
 * The Schedule Builder, from an empty period to a published one. The first
 * stage is `children`, already in the page; the rest load as the section comes
 * near, as one picture whose pieces say which frames they are in.
 */
export function BuilderDemo({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stagesRef = useRef<HTMLDivElement>(null);
  const isAutoPressRef = useRef(false);
  const loadingRef = useRef<Promise<BuilderStages> | null>(null);
  const isStill = useIsStill();
  const [pressedFrame, setFrame] = useState("idle");
  const [stages, setStages] = useState<BuilderStages | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => setFrame("idle"), [isStill]);

  // As a still, the schedule it ends with. Until that has loaded, the start.
  const frame = isStill && stages ? "pub" : pressedFrame;
  const frameNumber = stages?.frames.indexOf(frame) ?? -1;

  useLayoutEffect(() => {
    for (const piece of stagesRef.current?.querySelectorAll<HTMLElement>("[data-frames]") ?? []) {
      piece.hidden = !piece.dataset.frames?.split(" ").includes(String(frameNumber));
    }
  }, [frameNumber]);

  // Planning fills the counts day by day, then the result waits for its answer.
  useEffect(() => {
    if (!frame.startsWith("plan")) return;
    const next = stages?.frames[frameNumber + 1];
    if (!next) return;
    const timer = setTimeout(() => setFrame(next), PLANNING_FRAME_MS);
    return () => clearTimeout(timer);
  }, [frame, frameNumber, stages]);

  const load = useCallback(() => {
    loadingRef.current ??= import("./captures/builder-stages.json").then(
      (module) => {
        setStages(module.default);
        return module.default;
      },
      (error: unknown) => {
        // A dropped connection shouldn't leave the button dead for good.
        loadingRef.current = null;
        throw error;
      },
    );
    return loadingRef.current;
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        load().catch(() => {});
      },
      { rootMargin: "600px" },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [load]);

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    const button = (event.target as Element).closest<HTMLElement>("[data-do]");
    const next = button?.dataset.do?.replace("b=", "");
    if (!isStage(next)) return;
    const isAutoPress = isAutoPressRef.current;
    load().then(
      ({ frames }) => {
        setFrame(next === "plan" ? frames[0]! : next);
        if (isAutoPress) return;
        setAnnouncement(ANNOUNCEMENTS[next]);
        rootRef.current?.focus({ preventScroll: true });
      },
      () => !isAutoPress && setAnnouncement("That didn't load. Try again."),
    );
  }

  return (
    <AutoplayDemo
      rootRef={rootRef}
      isAutoPressRef={isAutoPressRef}
      steps={DEMO_STEPS.builder}
      pointer="mouse"
      stillLabel={isStill ? "Two weeks in DubGrid, with every shift filled" : undefined}
      onReset={() => setFrame("idle")}
    >
      <div
        ref={rootRef}
        role="group"
        aria-label="The Schedule Builder in DubGrid"
        tabIndex={-1}
        className="landing-window"
        onClick={handleClick}
      >
        <div hidden={frameNumber >= 0}>{children}</div>
        {frameNumber >= 0 && stages && (
          <div ref={stagesRef}>
            <div className="landing-wide">
              <LandingPicture name="build" html={stages.html} />
            </div>
            <div className="landing-narrow">{children}</div>
          </div>
        )}
        <p role="status" className="sr-only">
          {announcement}
        </p>
      </div>
    </AutoplayDemo>
  );
}
