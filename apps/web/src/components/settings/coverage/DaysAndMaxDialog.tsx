"use client";

import { useId, useState } from "react";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { NumberField } from "@/components/ui/number-field";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import {
  hasMaximum,
  serializeDraft,
  setSameEveryDay,
  WEEK_DAYS,
  withConsistentMaximums,
  type CoverageDraft,
} from "./coverage-table";

/**
 * One job on one shift: for each day, the fewest staff and, only when asked for,
 * the most Auto-build may schedule. Done puts it in the page, whose Save saves it.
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
  const [limited, setLimited] = useState(() => hasMaximum(savedDraft));
  const isRequired = draft.values.some((value) => value > 0);
  const showMaximum = limited && isRequired;
  const change = (next: CoverageDraft) => setDraft(withConsistentMaximums(next));
  const changeDay = (index: number, day: { minimum?: number; maximum?: number | null }) => {
    const values = [...draft.values];
    const maximums = [...draft.maximums];
    if (day.minimum !== undefined) {
      // A day that starts needing someone takes the limit the other days have.
      if (showMaximum && !values[index] && day.minimum > 0) maximums[index] = day.minimum;
      values[index] = day.minimum;
    }
    if (day.maximum !== undefined) maximums[index] = day.maximum;
    change({ ...draft, values, maximums });
  };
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
        <div className="dg-coverage-options">
          <label className="dg-coverage-check">
            <input
              type="checkbox"
              className="dg-checkbox"
              checked={draft.everyDay}
              onChange={(event) => change(setSameEveryDay(draft, event.target.checked))}
            />
            Same every day
          </label>
          <label className="dg-coverage-check">
            <input
              type="checkbox"
              className="dg-checkbox"
              checked={showMaximum}
              disabled={!isRequired}
              aria-describedby={`${id}-max-help`}
              onChange={(event) => {
                setLimited(event.target.checked);
                change({
                  ...draft,
                  maximums: event.target.checked ? [...draft.values] : draft.values.map(() => null),
                });
              }}
            />
            Set a maximum
          </label>
          <p id={`${id}-max-help`} className="dg-coverage-note">
            {isRequired
              ? "Auto-build stops at the maximum. You can still add more people by hand."
              : "A maximum is available once a day needs at least 1."}
          </p>
        </div>
        <table className="dg-coverage-days-table" data-has-maximum={showMaximum || undefined}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Minimum staff</th>
              {showMaximum ? <th scope="col">Maximum staff</th> : null}
            </tr>
          </thead>
          <tbody>
            {days.map(({ index, name }) => {
              const minimum = draft.values[index] ?? 0;
              return (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  <td>
                    <NumberField
                      aria-label={`Minimum staff, ${name}`}
                      className="dg-coverage-stepper"
                      min={0}
                      max={999}
                      emptyValue={0}
                      value={minimum}
                      onChange={(value) => changeDay(index, { minimum: value })}
                    />
                  </td>
                  {showMaximum ? (
                    <td>
                      <NumberField
                        nullable
                        aria-label={`Maximum staff, ${name}`}
                        className="dg-coverage-stepper"
                        min={Math.max(1, minimum)}
                        max={999}
                        disabled={minimum <= 0}
                        placeholder="No limit"
                        value={draft.maximums[index] ?? null}
                        onChange={(value) => changeDay(index, { maximum: value })}
                      />
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Modal>
      {unsavedChangesDialog}
    </>
  );
}
