"use client";

import type { ReactNode } from "react";

/**
 * Section heading used inside composite wizard steps, so each grouped sub-step
 * (e.g. "Departments" inside StructureStep) reads apart without per-step chrome.
 */
export default function CompositeSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="dg-onb-section">
      <div className="dg-onb-section-header">
        <h3 className="dg-onb-section-title">{title}</h3>
        {description && <p className="dg-onb-section-desc">{description}</p>}
      </div>
      <div className="dg-onb-section-body">{children}</div>
    </section>
  );
}
