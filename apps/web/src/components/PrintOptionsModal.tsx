"use client";

import { MaybeHint } from "@/components/ui/hint";
import { useEffect, useId, useMemo, useState, type ReactNode, type RefObject } from "react";
import { Printer } from "lucide-react";
import type { FocusArea, ShiftDisplayMode } from "@/types";
import type { ScheduleSpan } from "@/lib/schedule-view";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import Modal from "@/components/Modal";
import { preloadPrintView } from "@/components/PrintScheduleViewLazy";
import { SpanTabs } from "@/components/ui/span-tabs";
import { EDITOR_ACTION_LABELS } from "@/components/ui/editor-action-labels";
import { PRINT_FONT_SIZES, type PrintFontSizeKey } from "@/components/print-font-sizes";
import { defaultPrintChoice, printDateChoices } from "@/components/print-dates";
import { startingPrintConfig, type PrintConfig } from "@/components/print-config";
import { PRINT_PAPERS, printPaper, type PrintPaperKey } from "@/components/print-pages";
import { DEFAULT_ORGANIZATION_LABELS } from "@dubgrid/domain";

interface PrintOptionsModalProps {
  focusAreas: FocusArea[];
  currentSpanWeeks: ScheduleSpan;
  /** The first day of the period on screen. */
  viewStart: Date;
  payPeriodStartDate?: string | null;
  todayKey?: string;
  /** The last choices made, when the dialog opens again. */
  initialConfig?: PrintConfig | null;
  onPrint: (config: PrintConfig) => void;
  /** Holds the choices as they stand, for the browser's own Print. */
  choicesRef?: RefObject<PrintConfig | null>;
  onClose: () => void;
  focusAreaLabel?: string;
  shiftDisplayMode?: ShiftDisplayMode;
  returnFocus?: RefObject<HTMLElement | null>;
}

function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dg-modal-section">
      <div className="dg-modal-section-label">{label.toUpperCase()}</div>
      <div style={{ display: "flex" }}>{children}</div>
    </div>
  );
}

export default function PrintOptionsModal({
  focusAreas,
  currentSpanWeeks,
  viewStart,
  payPeriodStartDate = null,
  todayKey,
  initialConfig = null,
  onPrint,
  choicesRef,
  onClose,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
  shiftDisplayMode = "code",
  returnFocus,
}: PrintOptionsModalProps) {
  const areasLabelId = useId();
  // Spelled-out shift names only fit a week's columns on one page.
  const printsOneWeek = shiftDisplayMode === "name";
  const [starting] = useState(() =>
    startingPrintConfig({
      focusAreas,
      viewSpan: currentSpanWeeks,
      viewStart,
      payPeriodStartDate,
      todayKey,
      last: initialConfig,
      shiftDisplayMode,
    }),
  );
  const [selectedFocusAreas, setSelectedFocusAreas] = useState(starting.selectedFocusAreas);
  const [spanWeeks, setSpanWeeks] = useState(starting.spanWeeks);
  const [fontSizeKey, setFontSizeKey] = useState<PrintFontSizeKey>(
    PRINT_FONT_SIZES.find((size) => size.value === starting.fontSize)?.key ?? "medium",
  );
  const [paper, setPaper] = useState<PrintPaperKey>(starting.paper);
  const [color, setColor] = useState<PrintConfig["color"]>(starting.color);

  const dateChoices = useMemo(
    () =>
      printDateChoices({ viewSpan: currentSpanWeeks, viewStart, spanWeeks, payPeriodStartDate }),
    [currentSpanWeeks, viewStart, spanWeeks, payPeriodStartDate],
  );
  // Falls back to the default once the view or the period no longer offers it.
  const [dates, setDates] = useState<string | null>(
    () =>
      dateChoices.find((choice) => choice.starts.join() === initialConfig?.starts.join())?.value ??
      null,
  );
  const chosenDates =
    dateChoices.find((choice) => choice.value === dates) ??
    defaultPrintChoice(dateChoices, spanWeeks, todayKey);

  // Confirming here unmounts this modal and mounts the preview, which is a much
  // larger separate chunk. Fetching it while the user is still choosing options
  // keeps that swap from landing on an empty screen.
  useEffect(() => {
    void preloadPrintView().catch(() => {});
  }, []);

  const allSelected = selectedFocusAreas.length === focusAreas.length;
  const someSelected = selectedFocusAreas.length > 0 && !allSelected;
  const previewBlockedHint =
    focusAreas.length > 0 && selectedFocusAreas.length === 0
      ? `Choose at least one under ${focusAreaLabel} to preview`
      : null;

  function toggleFocusArea(name: string) {
    setSelectedFocusAreas((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name],
    );
  }

  const fontSize = PRINT_FONT_SIZES.find((size) => size.key === fontSizeKey)!.value;
  const choices = {
    fontSize,
    selectedFocusAreas,
    spanWeeks,
    starts: chosenDates.starts,
    paper,
    color,
  };
  useEffect(() => {
    if (!choicesRef) return;
    choicesRef.current = choices;
    return () => {
      choicesRef.current = null;
    };
  });

  return (
    <Modal
      title="Print schedule"
      onClose={onClose}
      returnFocus={returnFocus}
      footer={
        <div className="dg-modal-actions">
          <Button onClick={onClose} className="dg-btn dg-btn-secondary">
            {EDITOR_ACTION_LABELS.close}
          </Button>
          <MaybeHint content={previewBlockedHint}>
            <Button
              onClick={() => onPrint(choices)}
              disabled={previewBlockedHint !== null}
              className="dg-btn dg-btn-primary"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Printer size={13} aria-hidden="true" />
              Preview
            </Button>
          </MaybeHint>
        </div>
      }
    >
      <div className="dg-modal-section">
        <div className="dg-modal-section-label">VIEW</div>
        <div style={{ display: "flex" }}>
          <SpanTabs
            aria-label="View"
            items={[
              { value: "1", label: "1 Week" },
              { value: "2", label: "2 Weeks", disabled: printsOneWeek },
            ]}
            value={String(spanWeeks)}
            onChange={(value) => setSpanWeeks(value === "1" ? 1 : 2)}
          />
        </div>
        {printsOneWeek && (
          <p className="dg-form-hint" style={{ margin: "8px 0 0" }}>
            Full shift names print one week at a time.
          </p>
        )}
      </div>

      <Choice label="Dates">
        {dateChoices.length > 1 ? (
          <CustomSelect
            ariaLabel="Dates"
            value={chosenDates.value}
            options={dateChoices.map(({ value, label }) => ({ value, label }))}
            onChange={setDates}
          />
        ) : (
          <span className="dg-tabular-nums" style={{ fontSize: "var(--dg-fs-label)" }}>
            {chosenDates.label}
          </span>
        )}
      </Choice>

      <Choice label="Font size">
        <SpanTabs
          aria-label="Font size"
          items={PRINT_FONT_SIZES.map((size) => ({ value: size.key, label: size.label }))}
          value={fontSizeKey}
          onChange={setFontSizeKey}
        />
      </Choice>

      <div className="dg-modal-section">
        <div className="dg-modal-section-label">PAPER</div>
        <div style={{ display: "flex" }}>
          <SpanTabs
            aria-label="Paper"
            items={PRINT_PAPERS.map((item) => ({ value: item.key, label: item.label }))}
            value={paper}
            onChange={setPaper}
          />
        </div>
        <p className="dg-form-hint" style={{ margin: "8px 0 0" }}>
          {printPaper(paper).hint}, landscape
        </p>
      </div>

      <Choice label="Color">
        <SpanTabs
          aria-label="Color"
          items={[
            { value: "color", label: "Color" },
            { value: "mono", label: "Black and white" },
          ]}
          value={color}
          onChange={setColor}
        />
      </Choice>

      {focusAreas.length > 0 && (
        <div role="group" aria-labelledby={areasLabelId}>
          <div id={areasLabelId} className="dg-modal-section-label">
            {focusAreaLabel.toUpperCase()}
          </div>
          <div className="dg-checklist">
            <label className="dg-checkbox-row dg-checkbox-row--header">
              <input
                type="checkbox"
                className="dg-checkbox"
                checked={allSelected}
                ref={(input) => {
                  if (input) input.indeterminate = someSelected;
                }}
                onChange={() =>
                  setSelectedFocusAreas(allSelected ? [] : focusAreas.map((area) => area.name))
                }
              />
              All {focusAreaLabel}
            </label>
            {focusAreas.map((area) => (
              <label key={area.id} className="dg-checkbox-row">
                <input
                  type="checkbox"
                  className="dg-checkbox"
                  checked={selectedFocusAreas.includes(area.name)}
                  onChange={() => toggleFocusArea(area.name)}
                />
                {area.name}
              </label>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
