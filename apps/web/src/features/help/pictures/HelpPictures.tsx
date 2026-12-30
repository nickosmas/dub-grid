"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useState } from "react";
import { useShowsShiftNames } from "@/features/guides/useShowsShiftNames";
import { helpShot, type HelpPictureName, type HelpShot } from "./crops";
import "./help-pictures.css";

// The screens are markup, so they load when first shown. Each picture keeps its
// shape meanwhile, and nothing on the page moves.
const Screen = dynamic(() => import("./Screen").then((module) => module.Screen), { ssr: false });
const PhoneScreen = dynamic(() => import("./PhoneScreen").then((module) => module.PhoneScreen), {
  ssr: false,
});

/** Part of a screen, as wide as its place. */
function HelpPicture({
  shot: { from, of, crop, corner },
  isPeek,
}: {
  shot: HelpShot;
  isPeek?: true;
}) {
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

/** A picture with its parts numbered, and what it shows under it. */
function Numbered({ shot }: { shot: HelpShot }) {
  const { crop, widest, parts, caption } = shot;
  const [cropLeft, cropTop, cropWidth, cropHeight] = crop;
  const across = (x: number) => `${(x / cropWidth) * 100}%`;
  const down = (y: number) => `${(y / cropHeight) * 100}%`;
  return (
    <figure className="dg-help-figure" style={{ maxWidth: widest }}>
      <div className="relative" aria-hidden inert>
        <HelpPicture shot={shot} />
        {parts.map(({ number, box: [left, top, width, height] }) => (
          <div
            key={number}
            className="dg-help-point"
            style={{
              left: across(left - cropLeft),
              top: down(top - cropTop),
              width: across(width),
              height: down(height),
            }}
          >
            <span className={NUMBER}>{number}</span>
          </div>
        ))}
      </div>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** A close-up, how it looks elsewhere, and what each number is beside them. */
function CloseUp({ shot }: { shot: HelpShot }) {
  const { widest, parts, other } = shot;
  return (
    <div className="dg-help-close-up">
      <div className="dg-help-close-up__pictures" style={{ flexBasis: widest, maxWidth: widest }}>
        <Numbered shot={shot} />
        {other && <Numbered shot={other} />}
      </div>
      {parts.length > 0 && (
        <ol className="dg-help-close-up__key">
          {parts.map(({ line, number }) => (
            <li key={number}>
              <span className={NUMBER} aria-hidden>
                {number}
              </span>
              {line}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** What a section is about, on the app's own screens. */
export function HelpPictures({ names }: { names: HelpPictureName[] }) {
  const hasNames = useShowsShiftNames();
  const shots = names.map((name) => ({ name, shot: helpShot(name, hasNames) }));
  const phones = shots.filter(({ shot }) => shot.from === "phone");
  return (
    <div className="dg-help-stage">
      {shots.map(({ name, shot }) => shot.from !== "phone" && <CloseUp key={name} shot={shot} />)}
      {phones.length > 0 && (
        <div className="dg-help-phones">
          {phones.map(({ name, shot }) => (
            <Numbered key={name} shot={shot} />
          ))}
        </div>
      )}
    </div>
  );
}

/** The corner of a screen, looking into the card that opens the pages about it. */
export function HelpPeek({ name }: { name: HelpPictureName }) {
  const hasNames = useShowsShiftNames();
  return (
    <div className="dg-help-peek" aria-hidden inert>
      <HelpPicture shot={helpShot(name, hasNames)} isPeek />
    </div>
  );
}
