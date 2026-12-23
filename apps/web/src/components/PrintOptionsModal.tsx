"use client";

import { MaybeHint } from "@/components/ui/hint";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import type { FocusArea, ShiftDisplayMode } from "@/types";
import { Button } from "@/components/Button";
import Modal from "@/components/Modal";
import { EDITOR_ACTION_LABELS } from "@/components/ui/editor-action-labels";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import { PRINT_FONT_SIZES, type PrintFontSizeKey } from "@/components/print-font-sizes";
import { DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";

export interface PrintConfig {
  fontSize: number;
  selectedFocusAreas: string[];
  spanWeeks: 1 | 2;
}

interface PrintOptionsModalProps {
  focusAreas: FocusArea[];
  currentSpanWeeks: 1 | 2 | "month";
  onPrint: (config: PrintConfig) => void;
  onClose: () => void;
  focusAreaLabel?: string;
  shiftDisplayMode?: ShiftDisplayMode;
}

export default function PrintOptionsModal({
  focusAreas,
  currentSpanWeeks,
  onPrint,
  onClose,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
  shiftDisplayMode = "code",
}: PrintOptionsModalProps) {
  // Spelled-out shift names only fit a week's columns on one page.
  const printsOneWeek = shiftDisplayMode === "name";
  // A printed month is too narrow to read, so a month on screen prints its
  // first two weeks.
  const defaultSpanWeeks: 1 | 2 = printsOneWeek || currentSpanWeeks === 1 ? 1 : 2;
  const [selectedFocusAreas, setSelectedFocusAreas] = useState<string[]>(
    focusAreas.map((w) => w.name),
  );
  const [spanWeeks, setSpanWeeks] = useState<1 | 2>(defaultSpanWeeks);
  const [fontSizeKey, setFontSizeKey] = useState<PrintFontSizeKey>("medium");

  // Confirming here unmounts this modal and mounts the preview, which is a much
  // larger separate chunk. Fetching it while the user is still choosing options
  // keeps that swap from landing on an empty screen.
  useEffect(() => {
    void import("@/components/PrintScheduleView");
  }, []);

  const allSelected = selectedFocusAreas.length === focusAreas.length;
  const previewBlockedHint =
    focusAreas.length > 0 && selectedFocusAreas.length === 0
      ? `Choose at least one under ${focusAreaLabel} to preview`
      : null;
  const hasUnsavedChanges =
    spanWeeks !== defaultSpanWeeks ||
    fontSizeKey !== "medium" ||
    JSON.stringify([...selectedFocusAreas].sort()) !==
      JSON.stringify([...focusAreas.map((focusArea) => focusArea.name)].sort());
  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges,
    onDiscard: onClose,
  });

  function handleActionClose() {
    if (requestClose()) {
      onClose();
    }
  }

  function toggleFocusArea(name: string) {
    setSelectedFocusAreas((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  }

  function toggleAll() {
    setSelectedFocusAreas(focusAreas.map((w) => w.name));
  }

  function handlePrint() {
    const fontSize = PRINT_FONT_SIZES.find((f) => f.key === fontSizeKey)!.value;
    onPrint({ fontSize, selectedFocusAreas, spanWeeks });
  }

  return (
    <>
      <Modal
        title="Print schedule"
        onClose={onClose}
        onRequestClose={requestClose}
        footer={
          <div className="dg-modal-actions">
            <Button onClick={handleActionClose} className="dg-btn dg-btn-secondary">
              {EDITOR_ACTION_LABELS.close}
            </Button>
            <MaybeHint content={previewBlockedHint}>
              <Button
                onClick={handlePrint}
                disabled={previewBlockedHint !== null}
                className="dg-btn dg-btn-primary"
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <Printer size={13} />
                Preview
              </Button>
            </MaybeHint>
          </div>
        }
      >
        {/* View */}
        <div className="dg-modal-section">
          <div className="dg-modal-section-label">VIEW</div>
          <div className="dg-span-tabs dg-span-tabs--light" style={{ display: "inline-flex" }}>
            {([1, 2] as const).map((n) => (
              <Button
                key={n}
                onClick={() => setSpanWeeks(n)}
                disabled={printsOneWeek && n !== 1}
                className={`dg-span-tab${spanWeeks === n ? " active" : ""}`}
                style={{ minWidth: 72 }}
              >
                {n === 1 ? "1 Week" : "2 Weeks"}
              </Button>
            ))}
          </div>
          {printsOneWeek && (
            <p className="dg-form-hint" style={{ margin: "8px 0 0" }}>
              Full shift names print one week at a time.
            </p>
          )}
        </div>

        {/* Font Size */}
        <div className="dg-modal-section">
          <div className="dg-modal-section-label">FONT SIZE</div>
          <div className="dg-span-tabs dg-span-tabs--light" style={{ display: "inline-flex" }}>
            {PRINT_FONT_SIZES.map((f) => (
              <Button
                key={f.key}
                onClick={() => setFontSizeKey(f.key)}
                className={`dg-span-tab${fontSizeKey === f.key ? " active" : ""}`}
                style={{ minWidth: 72 }}
              >
                {f.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Focus Areas */}
        {focusAreas.length > 0 && (
          <div>
            <div className="dg-modal-section-label">{focusAreaLabel.toUpperCase()}</div>
            <div className="dg-checklist">
              {/* All toggle */}
              <label className="dg-checkbox-row dg-checkbox-row--header">
                <input
                  type="checkbox"
                  className="dg-checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                />
                All {focusAreaLabel}
              </label>
              {/* Individual focus areas */}
              {focusAreas.map((w) => (
                <label key={w.name} className="dg-checkbox-row">
                  <input
                    type="checkbox"
                    className="dg-checkbox"
                    checked={selectedFocusAreas.includes(w.name)}
                    onChange={() => toggleFocusArea(w.name)}
                  />
                  {w.name}
                </label>
              ))}
            </div>
          </div>
        )}
      </Modal>
      {unsavedChangesDialog}
    </>
  );
}
