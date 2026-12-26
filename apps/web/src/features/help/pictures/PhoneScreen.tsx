"use client";

import "@/components/landing/captures/captures.css";
import captures from "@/components/landing/captures/pictures.json";

const Capture = ({ html }: { html: string }) => (
  <div className="landing-picture" dangerouslySetInnerHTML={{ __html: html }} />
);

/** The phone app in a phone, from the landing page's own generated screens. */
export function PhoneScreen({ of }: { of: string }) {
  return (
    <div className="dg-help-phone">
      <Capture html={captures.home} />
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
