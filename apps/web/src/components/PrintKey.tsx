import type { CSSProperties, ReactNode } from "react";
import type { AbsenceType, AssignmentDefinition, FocusArea, IndicatorType } from "@/types";
import {
  PrintMentoredMark,
  PrintNoteMark,
  PRINT_CODE_JOB,
  PRINT_CODE_SEPARATOR,
  PRINT_PILL_RADIUS,
} from "@/components/PrintShiftPill";
import { printAbsenceFill } from "@/components/PrintSection";
import { legendGroupsByFocusArea } from "@/components/PrintLegend";
import { printInkOn } from "@/components/print-ink";
import { PRINT_INK, PRINT_MONO_BORDER } from "@/components/print-palette";
import { printType } from "@/components/print-font-sizes";
import { getFocusAreaInitials } from "@/components/schedule-grid/gridHelpers";
import { FILLED_PILL_BORDER } from "@/lib/colors";

/** What the printed rows show, so the key explains that and nothing else. */
export interface PrintedMarks {
  codes: AssignmentDefinition[];
  absences: AbsenceType[];
  /** Areas named only by their initials, on a shift worked outside its section. */
  areas: FocusArea[];
  mentored: boolean;
  indicators: IndicatorType[];
}

const KEY_GRID: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(13em, 1fr))",
  gap: "0.5em 1.5em",
};

function KeyBlock({
  heading,
  title,
  children,
  ...marks
}: {
  /** Opens a part of the key, under a rule. */
  heading?: string;
  title?: string | null;
  children: ReactNode;
  "data-print-absence-key"?: string;
  "data-print-area-key"?: string;
  "data-print-mentored-key"?: string;
  "data-print-indicator-legend"?: string;
}) {
  return (
    <div {...marks} data-print-legend="" style={{ paddingBottom: "0.9em" }}>
      {heading && (
        <h3
          style={{
            margin: 0,
            padding: "0.8em 0 0.6em",
            borderTop: `1px solid ${PRINT_INK.border}`,
            fontSize: "1em",
            fontWeight: 600,
            color: PRINT_INK.heading,
          }}
        >
          {heading}
        </h3>
      )}
      {title && (
        <div
          style={{
            fontSize: printType(0.85),
            fontWeight: 600,
            color: PRINT_INK.muted,
            letterSpacing: "0.04em",
            paddingBottom: "0.4em",
          }}
        >
          {title}
        </div>
      )}
      {children}
    </div>
  );
}

function KeyItem({ swatch, name }: { swatch: ReactNode; name: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.5em", minWidth: 0 }}>
      {swatch}
      <span style={{ fontSize: printType(0.9), color: PRINT_INK.text }}>{name}</span>
    </div>
  );
}

/**
 * A code in the key, drawn as the printed pill draws it: the shift code, then
 * a smaller, lighter job after a dot ("D·s"), in a pill's own corners.
 */
function KeySwatch({
  label,
  secondaryLabel = null,
  style,
}: {
  label: string;
  secondaryLabel?: string | null;
  style: CSSProperties;
}) {
  return (
    <span
      data-print-key-swatch=""
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: PRINT_PILL_RADIUS.single,
        padding: "0.3em 0.6em",
        flexShrink: 0,
        minWidth: "3em",
        lineHeight: 1.15,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {/* One inline label, so its parts share a baseline and the line centres. */}
      <span>
        <span style={{ fontSize: "1.05em", fontWeight: 600 }}>{label}</span>
        {secondaryLabel ? (
          <>
            <span aria-hidden="true" style={PRINT_CODE_SEPARATOR("1.05em")}>
              ·
            </span>
            <span style={PRINT_CODE_JOB("1.05em")}>{secondaryLabel}</span>
          </>
        ) : null}
      </span>
    </span>
  );
}

/** The key as blocks that each stay whole when pages break. */
export function printKeyBlocks({
  marks,
  focusAreas,
  focusAreaLabel,
  isNameMode,
  mono,
  noteNumbers,
  labelParts,
}: {
  marks: PrintedMarks;
  focusAreas: FocusArea[];
  focusAreaLabel: string;
  isNameMode: boolean;
  mono: boolean;
  noteNumbers: ReadonlyMap<number, number> | null;
  labelParts: (code: AssignmentDefinition) => {
    primaryLabel: string;
    secondaryLabel?: string | null;
  };
}): ReactNode[] {
  // Full shift names already say what each pill is, so only codes need a key.
  const codeGroups = isNameMode ? [] : legendGroupsByFocusArea(marks.codes, focusAreas);
  const absences = isNameMode ? [] : marks.absences;
  const blocks: ReactNode[] = [];
  const heading = () => (blocks.length === 0 ? (isNameMode ? "Key" : "Shift key") : undefined);

  codeGroups.forEach((group, index) => {
    blocks.push(
      <KeyBlock key={`codes-${index}`} heading={heading()} title={group.title}>
        <div style={KEY_GRID}>
          {group.items.map((code) => {
            const parts = labelParts(code);
            return (
              <KeyItem
                key={code.id}
                name={code.name}
                swatch={
                  <KeySwatch
                    label={parts.primaryLabel}
                    secondaryLabel={parts.secondaryLabel}
                    style={
                      mono
                        ? {
                            background: PRINT_INK.surface,
                            color: PRINT_INK.text,
                            border: PRINT_MONO_BORDER,
                          }
                        : {
                            background: code.color,
                            color: printInkOn(code.text, code.color),
                            border: FILLED_PILL_BORDER,
                          }
                    }
                  />
                }
              />
            );
          })}
        </div>
      </KeyBlock>,
    );
  });

  if (absences.length > 0) {
    blocks.push(
      <KeyBlock key="absences" data-print-absence-key="" heading={heading()} title="Absences">
        <div style={KEY_GRID}>
          {absences.map((absence) => (
            <KeyItem
              key={absence.id}
              name={absence.name || absence.label}
              swatch={<KeySwatch label={absence.label} style={printAbsenceFill(absence, mono)} />}
            />
          ))}
        </div>
      </KeyBlock>,
    );
  }

  if (marks.areas.length > 0) {
    blocks.push(
      <KeyBlock key="areas" data-print-area-key="" heading={heading()} title={focusAreaLabel}>
        <div style={KEY_GRID}>
          {marks.areas.map((area) => (
            <KeyItem
              key={area.id}
              name={area.name}
              swatch={
                <span
                  style={{
                    minWidth: "3em",
                    textAlign: "center",
                    fontSize: printType(0.9),
                    fontWeight: 600,
                    color: PRINT_INK.text,
                    flexShrink: 0,
                  }}
                >
                  {getFocusAreaInitials(area.name)}
                </span>
              }
            />
          ))}
        </div>
      </KeyBlock>,
    );
  }

  if (marks.mentored) {
    blocks.push(
      <KeyBlock key="mentored" data-print-mentored-key="" heading={heading()}>
        <KeyItem name="Mentored assignment" swatch={<PrintMentoredMark hidden />} />
      </KeyBlock>,
    );
  }

  if (marks.indicators.length > 0) {
    blocks.push(
      <KeyBlock key="notes" data-print-indicator-legend="" heading="Schedule notes">
        <div style={KEY_GRID}>
          {marks.indicators.map((indicator) => (
            <KeyItem
              key={indicator.id}
              name={indicator.name}
              swatch={
                <span data-print-key-note={indicator.id} style={{ display: "inline-flex" }}>
                  <PrintNoteMark
                    note={{ ...indicator, number: noteNumbers?.get(indicator.id) }}
                    rim={PRINT_INK.text}
                  />
                </span>
              }
            />
          ))}
        </div>
      </KeyBlock>,
    );
  }

  return blocks;
}
