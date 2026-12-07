"use client";

import { useMemo } from "react";

/** One row of a Staff column: the name, the line under it, and the trailing designation. */
export interface StaffColumnRow {
  name: string;
  /** The smaller line under the name, such as the person's roles. */
  detail?: string | null;
  designation?: string | null;
}

export interface StaffColumnFonts {
  name: string;
  detail: string;
  designation: string;
}

export interface StaffColumnBox {
  /** Padding, avatar and the gaps around them: everything in the cell that isn't text. */
  chrome: number;
  /** The gap before the trailing designation. */
  designationGap: number;
  /** Room for a status mark beside the name. */
  nameExtra?: number;
  min: number;
  max: number;
}

type Measure = (text: string, font: string) => number;

/** The narrowest Staff column that shows every row's name, detail line and designation whole. */
export function fitStaffColumnWidth(
  rows: readonly StaffColumnRow[],
  fonts: StaffColumnFonts,
  box: StaffColumnBox,
  measure: Measure,
): number {
  let widest = 0;
  for (const row of rows) {
    const text = Math.max(
      measure(row.name, fonts.name) + (box.nameExtra ?? 0),
      row.detail ? measure(row.detail, fonts.detail) : 0,
    );
    const designation = row.designation
      ? box.designationGap + measure(row.designation, fonts.designation)
      : 0;
    widest = Math.max(widest, text + designation);
  }
  return Math.min(box.max, Math.max(box.min, Math.ceil(box.chrome + widest)));
}

let canvasContext: CanvasRenderingContext2D | null | undefined;

function measureInBrowser(text: string, font: string): number {
  if (canvasContext === undefined) {
    canvasContext =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  if (!canvasContext) return text.length * 8;
  canvasContext.font = font;
  return canvasContext.measureText(text).width;
}

function pageFontFamily(): string {
  if (typeof document === "undefined") return "Inter, system-ui, sans-serif";
  return getComputedStyle(document.body).fontFamily || "Inter, system-ui, sans-serif";
}

/** A font as [weight, size in px]; the family is the page's own. */
export type StaffColumnFontSize = readonly [number, number];

/** Sizes a Staff column to its widest row, measured in the page's own font. */
export function useStaffColumnWidth(
  rows: readonly StaffColumnRow[],
  sizes: {
    name: StaffColumnFontSize;
    detail: StaffColumnFontSize;
    designation: StaffColumnFontSize;
  },
  box: StaffColumnBox,
): number {
  // Callers rebuild rows, sizes and box each render, so their contents are the dependency.
  const rowsKey = rows
    .map((row) => `${row.name}|${row.detail ?? ""}|${row.designation ?? ""}`)
    .join("\n");
  const layoutKey = JSON.stringify([sizes, box]);
  return useMemo(() => {
    const family = pageFontFamily();
    const font = ([weight, size]: StaffColumnFontSize) => `${weight} ${size}px ${family}`;
    return fitStaffColumnWidth(
      rows,
      { name: font(sizes.name), detail: font(sizes.detail), designation: font(sizes.designation) },
      box,
      measureInBrowser,
    );
  }, [rowsKey, layoutKey]);
}
