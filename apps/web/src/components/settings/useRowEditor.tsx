"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";

/** A saved row's id, or `new` for the row being added. */
export type RowId = number | "new";

interface OpenRow<Draft> {
  id: RowId;
  draft: Draft;
  /** What a new row started as. */
  blank: Draft;
  /** The rows there were when this one opened. */
  knownIds: ReadonlySet<number>;
}

interface UseRowEditorOptions<Row, Draft> {
  /** Names the list to the navigation guard. */
  guardId: string;
  rows: Row[];
  blank: Draft;
  toDraft: (row: Row) => Draft;
  /** Whether two drafts save the same thing. */
  isSame: (a: Draft, b: Draft) => boolean;
  isValid: (draft: Draft, id: RowId) => boolean;
  /** Saves the draft and says whether it worked, having shown any failure itself. */
  onSave: (draft: Draft, id: RowId) => Promise<boolean>;
}

/**
 * A settings list with one row open at a time. Opening another row, closing a
 * changed one and leaving the page all ask before they drop an edit. Each row
 * carries `data-row-id`, which is how focus follows the editor in and out.
 */
export function useRowEditor<Row extends { id: number }, Draft>({
  guardId,
  rows,
  blank,
  toDraft,
  isSame,
  isValid,
  onSave,
}: UseRowEditorOptions<Row, Draft>) {
  const [state, setState] = useState<OpenRow<Draft> | null>(null);
  const [saving, setSaving] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const next = useRef<{ id: RowId | null; blank?: Draft }>({ id: null });
  const latest = useRef({ rows, blank, toDraft });
  latest.current = { rows, blank, toDraft };

  const openRow = state && state.id !== "new" ? rows.find((row) => row.id === state.id) : undefined;
  const open = state && (state.id === "new" || openRow) ? state : null;
  const openId = open?.id ?? null;
  const isDirty = open ? !isSame(open.draft, openRow ? toDraft(openRow) : open.blank) : false;
  const canSave = open ? isDirty && isValid(open.draft, open.id) : false;

  const show = useCallback((id: RowId | null, start?: Draft) => {
    const { rows: current, blank: usual, toDraft: read } = latest.current;
    const empty = start ?? usual;
    const row = id === "new" ? undefined : current.find((candidate) => candidate.id === id);
    setState(
      id === "new" || row
        ? {
            id: id as RowId,
            draft: row ? read(row) : empty,
            blank: empty,
            knownIds: new Set(current.map((candidate) => candidate.id)),
          }
        : null,
    );
  }, []);

  const save = async (): Promise<boolean> => {
    if (!open || !canSave || saving) return false;
    setSaving(true);
    try {
      const saved = await onSave(open.draft, open.id);
      if (saved) show(null);
      return saved;
    } finally {
      setSaving(false);
    }
  };

  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: isDirty,
    onDiscard: () => show(next.current.id, next.current.blank),
    onSave: canSave ? save : undefined,
    onSaved: () => show(next.current.id, next.current.blank),
  });
  useNavigationGuard(guardId, {
    isDirty: () => isDirty && !saving,
    save: canSave ? save : undefined,
  });

  /** `start` is what a new row begins as, when that depends on where it is added. */
  const openEditor = (id: RowId, start?: Draft) => {
    if (saving) return;
    if (id === openId && (id !== "new" || !start || (open && isSame(start, open.blank)))) return;
    next.current = { id, blank: start };
    if (requestClose()) show(id, start);
  };

  const focusIn = useCallback((id: RowId, selector: string) => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-row-id="${id}"]`)
      ?.querySelector<HTMLElement>(selector)
      ?.focus();
  }, []);
  const focusName = useCallback((id: RowId) => focusIn(id, "input"), [focusIn]);

  const previousId = useRef<RowId | null>(null);
  useEffect(() => {
    const closedId = previousId.current;
    previousId.current = openId;
    if (openId !== null) focusName(openId);
    // Closing took the focused button with it; the row's own Edit takes over.
    else if (closedId !== null && document.activeElement === document.body) {
      focusIn(closedId, 'button[aria-label^="Edit "]');
    }
  }, [focusIn, focusName, openId]);

  return {
    listRef,
    openId,
    draft: open?.draft ?? blank,
    /**
     * The rows to draw. While a new one is open, a row that has just appeared
     * may be that same one arriving from the server before its save returned.
     */
    shownRows: openId === "new" ? rows.filter((row) => open?.knownIds.has(row.id)) : rows,
    isDirty,
    canSave,
    saving,
    openEditor,
    focusName,
    edit: (change: Partial<Draft>) =>
      setState((current) =>
        current ? { ...current, draft: { ...current.draft, ...change } } : current,
      ),
    save,
    discard: () => show(openId, open?.blank),
    close: () => show(null),
    /** For a row that was archived: an edit open in another row stays. */
    closeRow: (id: RowId) => setState((current) => (current?.id === id ? null : current)),
    unsavedChangesDialog,
  };
}
