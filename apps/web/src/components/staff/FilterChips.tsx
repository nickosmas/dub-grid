"use client";

import { Button } from "@/components/Button";
import { clearFiltersLabel } from "@/components/ClearFiltersButton";
import { CloseButton } from "@/components/ui/CloseButton";

export interface FilterChip {
  label: string;
  onClear: () => void;
}

/** The filters that are on, each with its own way off. Renders nothing when none is. */
export function FilterChips({
  chips,
  onClearAll,
}: {
  chips: readonly FilterChip[];
  onClearAll: () => void;
}) {
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <span
          key={chip.label}
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-[var(--dg-color-border)] bg-[var(--dg-color-bg-secondary)] px-2 py-1 text-[length:var(--dg-type-badge-size)] font-medium text-[var(--dg-color-text-secondary)]"
        >
          <span className="min-w-0 truncate">{chip.label}</span>
          <CloseButton
            size="xs"
            onClick={chip.onClear}
            aria-label={`Clear ${chip.label}`}
            className="ml-0.5"
          />
        </span>
      ))}
      <Button type="button" className="dg-btn dg-btn-ghost dg-btn-sm" onClick={onClearAll}>
        {clearFiltersLabel(chips.length)}
      </Button>
    </div>
  );
}
