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

type Stages = { frames: string[]; html: string };
type StagedDemoName = "builder" | "access";
type Definition = {
  picture: string;
  label: string;
  /** What it shows, and which frame, where it is only a picture. */
  stillLabel: string;
  still: string;
  /** The stage in the page itself; the rest are loaded. */
  first: string;
  load: () => Promise<{ default: Stages }>;
  /** What each stage tells a screen reader. */
  announcements: Record<string, string>;
};

const PLANNING_FRAME_MS = 190;

const DEMOS: Record<StagedDemoName, Definition> = {
  builder: {
    picture: "build",
    label: "The Schedule Builder in DubGrid",
    stillLabel: "Two weeks in DubGrid, with every shift filled",
    still: "pub",
    first: "idle",
    load: () => import("./captures/builder-stages.json"),
    announcements: {
      idle: "Back to an empty schedule.",
      plan: "Building the schedule.",
      ready: "A schedule is ready to review.",
      built: "Added to the draft.",
      draft: "The schedule is filled. Publish when you're ready.",
      review: "Check the changes, then publish.",
      pub: "Schedule published.",
    },
  },
  access: {
    picture: "perm",
    label: "Making someone an Admin in DubGrid",
    stillLabel:
      "Edit permissions in DubGrid, with a switch for each thing an Admin can see or change",
    still: "edit-2",
    first: "list",
    load: () => import("./captures/access-stages.json"),
    announcements: {
      list: "Back to the staff list.",
      panel: "Diane Patterson is a User.",
      roles: "Choose an access role.",
      confirm: "Confirm the change to Admin.",
      admin: "Diane Patterson is now an Admin.",
      "edit-0": "Choose what Diane Patterson can do.",
      "edit-1": "Diane Patterson can approve shift requests.",
      "edit-2": "Diane Patterson can approve shift requests and manage staff.",
      review: "Check the changes, then save.",
      saved: "Permissions saved.",
      done: "Diane Patterson is an Admin in the staff list.",
    },
  },
};

/**
 * A task in the web app, from its first screen to its last. The first stage is
 * `children`, already in the page; the rest load as the section comes near, as
 * one picture whose pieces say which frames they are in.
 */
export function StagedDemo({ demo, children }: { demo: StagedDemoName; children: ReactNode }) {
  const { picture, label, stillLabel, still, first, load: loadStages, announcements } = DEMOS[demo];
  const rootRef = useRef<HTMLDivElement>(null);
  const stagesRef = useRef<HTMLDivElement>(null);
  const isAutoPressRef = useRef(false);
  const loadingRef = useRef<Promise<Stages> | null>(null);
  const isStill = useIsStill();
  const [pressedFrame, setFrame] = useState(first);
  const [stages, setStages] = useState<Stages | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => setFrame(first), [first, isStill]);

  // Until the still has loaded, the start.
  const frame = isStill && stages ? still : pressedFrame;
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
    loadingRef.current ??= loadStages().then(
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
  }, [loadStages]);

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
    const next = button?.dataset.do?.replace(/^\w=/, "");
    if (!next) return;
    const isAutoPress = isAutoPressRef.current;
    load().then(
      ({ frames }) => {
        setFrame(next === "plan" ? frames[0]! : next);
        if (isAutoPress) return;
        setAnnouncement(announcements[next] ?? "");
        rootRef.current?.focus({ preventScroll: true });
      },
      () => !isAutoPress && setAnnouncement("That didn't load. Try again."),
    );
  }

  return (
    <AutoplayDemo
      rootRef={rootRef}
      isAutoPressRef={isAutoPressRef}
      steps={DEMO_STEPS[demo]}
      pointer="mouse"
      stillLabel={isStill ? stillLabel : undefined}
      onReset={() => setFrame(first)}
    >
      <div
        ref={rootRef}
        role="group"
        aria-label={label}
        tabIndex={-1}
        className="landing-window"
        onClick={handleClick}
      >
        <div hidden={frameNumber >= 0}>{children}</div>
        {frameNumber >= 0 && stages && (
          <div ref={stagesRef}>
            <div className="landing-wide">
              <LandingPicture name={picture} html={stages.html} />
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
