"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useState } from "react";
import { useShowsShiftNames } from "@/features/guides/useShowsShiftNames";
import { helpPicture, type HelpPictureName } from "./crops";
import "./help-pictures.css";

// The screens are markup, so they load when first shown. Each picture keeps its
// shape meanwhile, and nothing on the page moves.
const Screen = dynamic(() => import("./Screen").then((module) => module.Screen), { ssr: false });
const PhoneScreen = dynamic(() => import("./PhoneScreen").then((module) => module.PhoneScreen), {
  ssr: false,
});

/** One picture, as wide as its place. */
function HelpPicture({ name }: { name: HelpPictureName }) {
  const hasNames = useShowsShiftNames();
  const { from, of, crop } = helpPicture(name);
  const [left, top, width, height] = crop;
  const frameRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const fit = () => setScale(frame.clientWidth / width);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [width]);
  const screen = typeof of === "string" ? of : hasNames ? of.names : of.codes;
  return (
    <div
      ref={frameRef}
      className={`dg-help-picture ${from === "phone" ? "dg-help-picture--phone" : ""}`}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <div
        className="dg-help-picture__screen"
        style={{ transform: `scale(${scale}) translate(${-left}px, ${-top}px)` }}
      >
        {from === "phone" ? <PhoneScreen of={screen} /> : <Screen from={from} of={screen} />}
      </div>
    </div>
  );
}

/** What a section is about, on the app's own screens. The words beside it say the same. */
export function HelpPictures({ names }: { names: HelpPictureName[] }) {
  const pictures = names.map((name) => ({ name, ...helpPicture(name) }));
  const goesOn = pictures.every((picture) => picture.goesOn);
  return (
    <div className={`dg-help-stage ${goesOn ? "dg-help-stage--goes-on" : ""}`} aria-hidden inert>
      {pictures.map(({ name, crop, widest }) => (
        <div key={name} style={{ flexGrow: crop[2] / crop[3], maxWidth: widest }}>
          <HelpPicture name={name} />
        </div>
      ))}
    </div>
  );
}

/** The top of a screen, looking into the card that opens the pages about it. */
export function HelpPeek({ name }: { name: HelpPictureName }) {
  return (
    <div className="dg-help-peek" aria-hidden inert>
      <HelpPicture name={name} />
    </div>
  );
}
