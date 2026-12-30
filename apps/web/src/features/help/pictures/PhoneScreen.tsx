"use client";

import { useId, useLayoutEffect, useRef } from "react";
import "@/components/landing/captures/captures.css";
import captures from "@/components/landing/captures/pictures.json";
import { type DemoState, matchesDemoCondition } from "@/components/landing/landing-demo-state";

/**
 * One generated screen. Its colors are named by id, and a page can show the same
 * screen twice with a different part hidden, so each copy gets names of its own.
 */
function Capture({ html }: { html: string }) {
  const own = useId().replace(/\W/g, "");
  const named = html.replace(/(\bid="|url\(#)/g, `$1${own}-`);
  return <div className="landing-picture" dangerouslySetInnerHTML={{ __html: named }} />;
}

/** Moments in the landing page's demo of the app's Requests tab, on a staff member's phone or a manager's. */
const MOMENTS: Record<string, { of: "staff" | "mgr"; state: DemoState }> = {
  requests: { of: "staff", state: {} },
  request: { of: "staff", state: { mine: "trade" } },
  claim: { of: "staff", state: { mine: "claim" } },
  approve: { of: "mgr", state: { trade: "waiting", claim: "waiting", card: "claim" } },
  past: { of: "staff", state: { staffPast: "y" } },
  receipt: { of: "staff", state: { staffPast: "y", staffReceipt: "1" } },
};

/** The app's Requests tab with only what belongs to one moment. */
function Requests({ of, state }: { of: "staff" | "mgr"; state: DemoState }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    for (const piece of ref.current?.querySelectorAll<HTMLElement>("[data-if]") ?? []) {
      piece.hidden = !matchesDemoCondition(state, piece.dataset.if ?? "");
    }
  }, [state]);
  return (
    <div ref={ref}>
      <Capture html={captures[of]} />
    </div>
  );
}

/** The phone app in a phone, from the landing page's own generated screens. */
export function PhoneScreen({ of }: { of: string }) {
  const moment = MOMENTS[of];
  return (
    <div className="dg-help-phone">
      {moment ? <Requests {...moment} /> : <Capture html={captures.home} />}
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
