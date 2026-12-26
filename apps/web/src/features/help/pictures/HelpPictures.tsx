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

/** Part of a screen, as wide as its place. */
function HelpPicture({ name, isPeek }: { name: HelpPictureName; isPeek?: true }) {
  const hasNames = useShowsShiftNames();
  const { shot, named } = helpPicture(name);
  const { from, of, crop, peek } = (hasNames && named) || shot;
  const [left, top, width, height] = (isPeek && peek) || crop;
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
        {from === "phone" ? <PhoneScreen of={of} /> : <Screen from={from} of={of} />}
      </div>
    </div>
  );
}

/** What a section is about, on the app's own screens. The words beside it say the same. */
export function HelpPictures({ names }: { names: HelpPictureName[] }) {
  const isPhones = names.every((name) => helpPicture(name).shot.from === "phone");
  return (
    <div className={`dg-help-stage ${isPhones ? "dg-help-stage--phones" : ""}`} aria-hidden inert>
      {names.map((name) => {
        const { shot, widest, goesOn } = helpPicture(name);
        const [, , width, height] = shot.crop;
        return (
          <div
            key={name}
            className={goesOn && "dg-help-stage__goes-on"}
            style={{ flexGrow: width / height, maxWidth: widest }}
          >
            <HelpPicture name={name} />
          </div>
        );
      })}
    </div>
  );
}

/** The corner of a screen, looking into the card that opens the pages about it. */
export function HelpPeek({ name }: { name: HelpPictureName }) {
  return (
    <div className="dg-help-peek" aria-hidden inert>
      <HelpPicture name={name} isPeek />
    </div>
  );
}
