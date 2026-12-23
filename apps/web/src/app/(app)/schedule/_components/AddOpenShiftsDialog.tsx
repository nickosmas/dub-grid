"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import CustomSelect from "@/components/CustomSelect";
import Modal from "@/components/Modal";
import { SpanTabs } from "@/components/ui/span-tabs";

/** A shift an area offers, with the jobs that go on it. */
export interface AddOpenShiftOption {
  shiftId: number;
  shiftName: string;
  /** "7:00 AM - 3:00 PM". */
  timeLabel: string;
  jobs: Array<{ jobId: number; name: string }>;
}

const MAX_COUNT = 10;
/** More shifts than this read better as a list than as segments. */
const MAX_SEGMENTS = 4;

/** Add open shifts to one area's day (item 64b, board B3). */
export default function AddOpenShiftsDialog({
  areaName,
  dateLabel,
  options,
  staffSee,
  onAdd,
  onClose,
}: {
  areaName: string;
  dateLabel: string;
  options: AddOpenShiftOption[];
  /** When staff see one: as it's added, once its period is published, or not at all. */
  staffSee: "now" | "whenPublished" | "never";
  onAdd: (shiftId: number, jobId: number, count: number) => Promise<void>;
  onClose: () => void;
}) {
  const [shiftId, setShiftId] = useState(options[0]?.shiftId ?? null);
  const shift = options.find((option) => option.shiftId === shiftId) ?? null;
  const [jobId, setJobId] = useState(shift?.jobs[0]?.jobId ?? null);
  const [count, setCount] = useState(1);
  const [saving, setSaving] = useState(false);

  const pickShift = (next: number) => {
    setShiftId(next);
    const jobs = options.find((option) => option.shiftId === next)?.jobs ?? [];
    if (!jobs.some((job) => job.jobId === jobId)) setJobId(jobs[0]?.jobId ?? null);
  };
  const job = shift?.jobs.find((item) => item.jobId === jobId) ?? null;
  const add = async () => {
    if (!shift || !job) return;
    setSaving(true);
    try {
      await onAdd(shift.shiftId, job.jobId, count);
    } finally {
      setSaving(false);
    }
  };
  const label = count === 1 ? "Add open shift" : `Add ${count} open shifts`;

  return (
    <Modal
      title="Add open shifts"
      subtitle={`${areaName} · ${dateLabel}`}
      onClose={onClose}
      disableOverlayClose={saving}
      footer={
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <Button
            type="button"
            className="dg-btn dg-btn-secondary"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="dg-btn dg-btn-primary"
            disabled={!shift || !job || saving}
            loading={saving}
            onClick={add}
          >
            {label}
          </Button>
        </div>
      }
    >
      {options.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: "var(--dg-color-text-secondary)" }}>
          Every shift in this area has started today. Open shifts can be added from tomorrow on.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span id="add-open-shift-shift" style={{ fontSize: 13, fontWeight: 600 }}>
              Shift
            </span>
            {options.length <= MAX_SEGMENTS ? (
              <SpanTabs
                aria-label="Shift"
                items={options.map((option) => ({
                  value: String(option.shiftId),
                  label: option.shiftName,
                }))}
                value={String(shiftId)}
                onChange={(value) => pickShift(Number(value))}
              />
            ) : (
              <CustomSelect
                id="add-open-shift-shift-select"
                ariaLabel="Shift"
                value={shiftId ?? options[0].shiftId}
                options={options.map((option) => ({
                  value: option.shiftId,
                  label: option.shiftName,
                }))}
                onChange={pickShift}
              />
            )}
            {shift ? (
              <span
                className="dg-tabular-nums"
                style={{ fontSize: 12, color: "var(--dg-color-text-secondary)" }}
              >
                {shift.timeLabel}
              </span>
            ) : null}
          </div>

          {shift && shift.jobs.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label htmlFor="add-open-shift-job" style={{ fontSize: 13, fontWeight: 600 }}>
                Job
              </label>
              <CustomSelect
                id="add-open-shift-job"
                ariaLabel="Job"
                value={jobId ?? shift.jobs[0].jobId}
                options={shift.jobs.map((item) => ({ value: item.jobId, label: item.name }))}
                onChange={setJobId}
              />
            </div>
          ) : null}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span id="add-open-shift-count" style={{ fontSize: 13, fontWeight: 600 }}>
              How many
            </span>
            <div
              role="group"
              aria-labelledby="add-open-shift-count"
              style={{
                display: "inline-flex",
                alignItems: "center",
                alignSelf: "flex-start",
                border: "1px solid var(--dg-color-border)",
                borderRadius: 8,
                overflow: "hidden",
              }}
            >
              <Hint content={hint(count <= 1 ? "Adds at least 1" : "One fewer")}>
                <button
                  type="button"
                  aria-label="One fewer"
                  disabled={count <= 1}
                  onClick={() => setCount((value) => Math.max(1, value - 1))}
                  className="dg-btn dg-btn-ghost dg-btn-sm"
                  style={{ borderRadius: 0, width: 36 }}
                >
                  &#8722;
                </button>
              </Hint>
              <span
                aria-live="polite"
                className="dg-tabular-nums"
                style={{ minWidth: 36, textAlign: "center", fontSize: 14, fontWeight: 600 }}
              >
                {count}
              </span>
              <Hint
                content={hint(count >= MAX_COUNT ? `Up to ${MAX_COUNT} at a time` : "One more")}
              >
                <button
                  type="button"
                  aria-label="One more"
                  disabled={count >= MAX_COUNT}
                  onClick={() => setCount((value) => Math.min(MAX_COUNT, value + 1))}
                  className="dg-btn dg-btn-ghost dg-btn-sm"
                  style={{ borderRadius: 0, width: 36 }}
                >
                  +
                </button>
              </Hint>
            </div>
          </div>

          {staffSee === "never" ? null : (
            <p style={{ margin: 0, fontSize: 13, color: "var(--dg-color-text-secondary)" }}>
              {staffSee === "now"
                ? `Staff who can work ${count === 1 ? "it" : "them"} see ${count === 1 ? "it" : "them"} right away.`
                : `Staff see ${count === 1 ? "it" : "them"} once this period is published.`}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
