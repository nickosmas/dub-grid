import type { ShiftTag } from "@/lib/shift-change-tags";

/** A shift panel corner chip's hint: what a change was, or that it isn't published yet. */
export function panelChipHint(chip: {
  tag: Pick<ShiftTag, "word" | "source">;
  detail: string;
}): string | null {
  if (chip.detail && chip.detail !== chip.tag.word) return chip.detail;
  return chip.tag.source === "draft" ? `${chip.tag.word}, not published yet` : null;
}
