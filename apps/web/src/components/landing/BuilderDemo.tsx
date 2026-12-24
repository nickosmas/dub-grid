"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { AutoplayDemo } from "./AutoplayDemo";
import { DEMO_STEPS } from "./demo-autoplay";
import { LandingPicture } from "./LandingPicture";
import { useIsStill } from "./use-is-still";

type Stage = "idle" | "ready" | "draft" | "pub";
type StagePictures = Record<string, string>;

const ANNOUNCEMENTS: Record<Stage, string> = {
  idle: "Back to the schedule as it was.",
  ready: "A schedule is ready to review.",
  draft: "Added to the draft. Publish when you're ready.",
  pub: "Schedule published.",
};

function isStage(value: string | undefined): value is Stage {
  return value !== undefined && value in ANNOUNCEMENTS;
}

/**
 * The Schedule Builder, from Build schedule to Publish. The first stage is
 * `children`, already in the page; the rest load as the section comes near.
 */
export function BuilderDemo({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const isAutoPressRef = useRef(false);
  const loadingRef = useRef<Promise<StagePictures> | null>(null);
  const isStill = useIsStill();
  const [pressedStage, setStage] = useState<Stage>("idle");
  const [pictures, setPictures] = useState<StagePictures | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => setStage("idle"), [isStill]);

  // As a still, the schedule it ends with. Until that has loaded, the start.
  const stage = isStill && pictures ? "pub" : pressedStage;

  const load = useCallback(() => {
    loadingRef.current ??= import("./captures/builder-stages.json").then(
      (module) => {
        setPictures(module.default);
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
      () => {
        setStage(next);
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
      stillLabel={isStill ? "The week’s schedule in DubGrid, with every shift filled" : undefined}
      onReset={() => setStage("idle")}
    >
      <div
        ref={rootRef}
        role="group"
        aria-label="The Schedule Builder in DubGrid"
        tabIndex={-1}
        className="landing-window"
        onClick={handleClick}
      >
        <div hidden={stage !== "idle"}>{children}</div>
        {stage !== "idle" && pictures && (
          <>
            <div className="landing-wide">
              <LandingPicture name="build" html={pictures[`build-${stage}`] ?? ""} />
            </div>
            <div className="landing-narrow">
              <LandingPicture name="build-m" html={pictures[`build-m-${stage}`] ?? ""} />
            </div>
          </>
        )}
        <p role="status" className="sr-only">
          {announcement}
        </p>
      </div>
    </AutoplayDemo>
  );
}
