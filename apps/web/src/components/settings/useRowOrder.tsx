"use client";

import { useMemo, useState } from "react";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { EditorActionRow } from "@/components/ui/editor-action-row";

/** Rows in `order`, with any it doesn't name, such as one just added, at the end. */
export function sortByOrder<Row extends { id: number }>(
  rows: readonly Row[],
  order: readonly number[] | null,
): Row[] {
  if (!order) return [...rows];
  const place = new Map(order.map((id, index) => [id, index]));
  return [...rows].sort(
    (a, b) => (place.get(a.id) ?? order.length) - (place.get(b.id) ?? order.length),
  );
}

/**
 * The order of a settings list while it is being changed. Dropping a row only
 * moves it on screen: nothing is saved until Save order, and leaving the page
 * asks first. An edit saved in the meantime keeps the saved order.
 */
export function useRowOrder<Row extends { id: number }>({
  guardId,
  rows,
  onSave,
}: {
  /** Names the list to the navigation guard. */
  guardId: string;
  /** The rows in their saved order. */
  rows: readonly Row[];
  /** Saves the order and says whether it worked, having shown any failure itself. */
  onSave: (ids: number[]) => Promise<boolean>;
}) {
  const [order, setOrder] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);
  const ordered = useMemo(() => sortByOrder(rows, order), [rows, order]);
  const isChanged = ordered.some((row, index) => row.id !== rows[index]?.id);

  const save = async (): Promise<boolean> => {
    if (!isChanged || saving) return false;
    setSaving(true);
    try {
      const isSaved = await onSave(ordered.map(({ id }) => id));
      if (isSaved) setOrder(null);
      return isSaved;
    } finally {
      setSaving(false);
    }
  };

  useNavigationGuard(`${guardId}:order`, { isDirty: () => isChanged && !saving, save });

  return {
    ordered,
    saving,
    move: (from: number, to: number) => {
      const ids = ordered.map(({ id }) => id);
      ids.splice(to, 0, ...ids.splice(from, 1));
      setOrder(ids);
    },
    /** Goes at the foot of the list, and is there only while the order has changed. */
    orderBar: isChanged ? (
      <EditorActionRow
        className="dg-footer-bar dg-row-editor-footer dg-order-bar"
        floating
        secondaryAction={
          <Button
            type="button"
            onClick={() => setOrder(null)}
            disabled={saving}
            className="dg-btn dg-btn-secondary dg-btn-sm"
          >
            Discard
          </Button>
        }
        primaryAction={
          <Button
            type="button"
            onClick={save}
            disabled={saving}
            className="dg-btn dg-btn-primary dg-btn-sm"
          >
            <ButtonLoading loading={saving}>Save order</ButtonLoading>
          </Button>
        }
      />
    ) : null,
  };
}
