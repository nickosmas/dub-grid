"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useState } from "react";
import { useShowsShiftNames } from "@/features/guides/useShowsShiftNames";
import { hasKey, helpShot, type HelpPictureName } from "./crops";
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
  const { from, of, crop, corner } = helpShot(name, hasNames);
  const [left, top, width, height] = (isPeek && corner) || crop;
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

const NUMBER =
  "flex size-[22px] flex-none items-center justify-center rounded-full bg-[var(--dg-color-brand)] text-[12px] leading-none font-semibold text-white tabular-nums";

/** A close-up with its parts numbered, and what each number is beside it. */
function CloseUp({ name }: { name: HelpPictureName }) {
  const hasNames = useShowsShiftNames();
  const { crop, widest, parts } = helpShot(name, hasNames);
  const [cropLeft, cropTop, cropWidth, cropHeight] = crop;
  const across = (x: number) => `${(x / cropWidth) * 100}%`;
  const down = (y: number) => `${(y / cropHeight) * 100}%`;
  return (
    <div className="dg-help-close-up">
      <div
        className="dg-help-close-up__picture"
        style={{ flexBasis: widest, maxWidth: widest }}
        aria-hidden
        inert
      >
        <HelpPicture name={name} />
        {parts.map(({ line, box: [left, top, width, height] }, index) => (
          <div
            key={line}
            className="dg-help-point"
            style={{
              left: across(left - cropLeft),
              top: down(top - cropTop),
              width: across(width),
              height: down(height),
            }}
          >
            <span className={NUMBER}>{index + 1}</span>
          </div>
        ))}
      </div>
      <ol className="dg-help-close-up__key">
        {parts.map(({ line }, index) => (
          <li key={line}>
            <span className={NUMBER} aria-hidden>
              {index + 1}
            </span>
            {line}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** What a section is about, on the app's own screens. */
export function HelpPictures({ names }: { names: HelpPictureName[] }) {
  const hasNames = useShowsShiftNames();
  if (names.every(hasKey)) {
    return (
      <div className="dg-help-stage dg-help-stage--close-ups">
        {names.map((name) => (
          <CloseUp key={name} name={name} />
        ))}
      </div>
    );
  }
  const isPhones = names.every((name) => helpShot(name).from === "phone");
  return (
    <div className={`dg-help-stage ${isPhones ? "dg-help-stage--phones" : ""}`} aria-hidden inert>
      {names.map((name) => {
        const { crop, widest, goesOn } = helpShot(name, hasNames);
        const [, , width, height] = crop;
        return (
          <div
            key={name}
            className={goesOn ? "dg-help-stage__goes-on" : undefined}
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
