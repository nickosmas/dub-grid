"use client";

import { useLayoutEffect, useRef } from "react";
import "@/components/landing/captures/captures.css";
import captures from "@/components/landing/captures/pictures.json";
import { type DemoState, matchesDemoCondition } from "@/components/landing/landing-demo-state";

const Capture = ({ html }: { html: string }) => (
  <div className="landing-picture" dangerouslySetInnerHTML={{ __html: html }} />
);

/** Moments in the landing page's demo of the app's Requests tab. */
const MOMENTS: Record<string, DemoState> = {
  requests: {},
  request: { trade: "waiting", mine: "trade" },
  receipt: { staffPast: "y", staffReceipt: "1" },
};

/** The app's Requests tab with only what belongs to one moment. */
function Requests({ moment }: { moment: DemoState }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const piece of ref.current?.querySelectorAll<HTMLElement>("[data-if]") ?? []) {
      piece.hidden = !matchesDemoCondition(moment, piece.dataset.if ?? "");
    }
  }, [moment]);
  return (
    <div ref={ref}>
      <Capture html={captures.staff} />
    </div>
  );
}

/** The phone app in a phone, from the landing page's own generated screens. */
export function PhoneScreen({ of }: { of: string }) {
  const moment = MOMENTS[of];
  return (
    <div className="dg-help-phone">
      {moment ? <Requests moment={moment} /> : <Capture html={captures.home} />}
      {of === "chg" && (
        <>
          <div className="dg-help-phone__scrim" />
          <div className="dg-help-phone__sheet">
            <Capture html={captures.chg} />
          </div>
        </>
      )}
    </div>
  );
}
