"use client";

import { useId, useState } from "react";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { NumberField } from "@/components/ui/number-field";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import {
  largestMinimum,
  serializeDraft,
  setSameEveryDay,
  WEEK_DAYS,
  withConsistentMaximum,
  type CoverageDraft,
} from "./coverage-table";

/**
 * One job on one shift: a minimum for each day, and the most Auto-build may
 * schedule. Done puts it in the page, whose Save saves it.
 */
export function DaysAndMaxDialog({
  title,
  areaName,
  draft: savedDraft,
  onDone,
  onClose,
}: {
  title: string;
  areaName: string;
  draft: CoverageDraft;
  onDone: (draft: CoverageDraft) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(savedDraft);
  const minimum = largestMinimum(draft);
  const change = (next: CoverageDraft) => setDraft(withConsistentMaximum(next));
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: serializeDraft(draft) !== serializeDraft(savedDraft),
    onDiscard: onClose,
  });

  const days = draft.everyDay
    ? [{ index: 0, name: "Every day" }]
    : WEEK_DAYS.map(({ index, name }) => ({ index, name }));

  return (
    <>
      <Modal
        title={title}
        subtitle={areaName}
        onClose={onClose}
        onRequestClose={requestClose}
        style={{ width: "min(480px, 100%)" }}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              className="dg-btn dg-btn-secondary"
              onClick={() => requestClose() && onClose()}
            >
              Cancel
            </Button>
            <Button type="button" className="dg-btn dg-btn-primary" onClick={() => onDone(draft)}>
              Done
            </Button>
          </div>
        }
      >
        <fieldset className="dg-coverage-fieldset">
          <legend>Minimum staff</legend>
          <label className="dg-coverage-check">
            <input
              type="checkbox"
              className="dg-checkbox"
              checked={draft.everyDay}
              onChange={(event) => change(setSameEveryDay(draft, event.target.checked))}
            />
            Same every day
          </label>
          {days.map((day) => (
            <div key={day.name} className="dg-coverage-day">
              <label htmlFor={`${id}-${day.index}`}>{day.name}</label>
              <NumberField
                id={`${id}-${day.index}`}
                aria-label={`Minimum staff, ${day.name}`}
                className="dg-coverage-stepper"
                min={0}
                max={999}
                emptyValue={0}
                value={draft.values[day.index] ?? 0}
                onChange={(value) => {
                  const values = [...draft.values];
                  values[day.index] = value;
                  change({ ...draft, values });
                }}
              />
            </div>
          ))}
        </fieldset>
        <fieldset className="dg-coverage-fieldset" aria-describedby={`${id}-max-help`}>
          <legend>Maximum staff</legend>
          {minimum > 0 ? (
            <>
              <label className="dg-coverage-check">
                <input
                  type="checkbox"
                  className="dg-checkbox"
                  checked={draft.maxStaff != null}
                  onChange={(event) =>
                    change({ ...draft, maxStaff: event.target.checked ? minimum : null })
                  }
                />
                Set a maximum
              </label>
              {draft.maxStaff != null ? (
                <div className="dg-coverage-day">
                  <label htmlFor={`${id}-max`}>Every day</label>
                  <NumberField
                    id={`${id}-max`}
                    aria-label="Maximum staff, Every day"
                    className="dg-coverage-stepper"
                    min={minimum}
                    max={999}
                    value={draft.maxStaff}
                    onChange={(maxStaff) => change({ ...draft, maxStaff })}
                  />
                </div>
              ) : null}
            </>
          ) : null}
          <p id={`${id}-max-help`} className="dg-coverage-note">
            {minimum > 0
              ? "Auto-build stops at this number. You can still add more people by hand."
              : "Available once a day needs at least 1."}
          </p>
        </fieldset>
      </Modal>
      {unsavedChangesDialog}
    </>
  );
}
