import { Fragment } from "react";
import { JobPreviewPill } from "./JobPreviewPill";
import type { ShiftDisplayMode } from "@/types";

export interface JobPreview {
  primary: string;
  secondary: string | null;
  bg: string;
}

/** A closed job: its name, what it is set to in words, and how the schedule draws it. */
export function JobSummary({
  name,
  facts,
  previews,
  shiftDisplayMode,
}: {
  name: string;
  facts: readonly { label: string; text: string }[];
  previews: readonly JobPreview[];
  shiftDisplayMode: ShiftDisplayMode;
}) {
  return (
    <>
      <div className="dg-job-summary">
        <div className="dg-edit-list-name">{name}</div>
        <dl className="dg-job-facts">
          {facts.map((fact) => (
            <Fragment key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.text}</dd>
            </Fragment>
          ))}
        </dl>
      </div>
      <div className="dg-job-previews dg-edit-list-wide" aria-hidden="true">
        {previews.map((preview) => (
          <JobPreviewPill
            key={`${preview.primary} ${preview.bg}`}
            {...preview}
            mode={shiftDisplayMode}
          />
        ))}
      </div>
    </>
  );
}
