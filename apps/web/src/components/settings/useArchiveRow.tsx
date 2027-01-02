"use client";

import { useState, type ReactNode } from "react";
import { Archive, Trash2 } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import type { DependencyInfo } from "@/features/settings/client";
import { checkDependenciesOrSay } from "./checkDependenciesOrSay";

interface UseArchiveRowOptions<Row> {
  onCheck?: (row: Row) => Promise<DependencyInfo>;
  /** Archives the row, or deletes it when nothing uses it. Shows its own outcome. */
  onRemove: (row: Row, isPermanent: boolean) => Promise<unknown>;
  /** What archiving leaves behind. */
  consequence: string;
  /** Offers a rename instead when the row is in use. */
  onRename?: (row: Row) => void;
}

/** Asks what uses a row, then asks to archive it, or to delete it when nothing does. */
export function useArchiveRow<Row extends { name: string }>({
  onCheck,
  onRemove,
  consequence,
  onRename,
}: UseArchiveRowOptions<Row>) {
  const [asking, setAsking] = useState<{ row: Row; uses: DependencyInfo | null } | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const archive = async (row: Row) => {
    if (!onCheck) {
      setAsking({ row, uses: null });
      return;
    }
    setIsChecking(true);
    try {
      const uses = await checkDependenciesOrSay(() => onCheck(row));
      if (uses) setAsking({ row, uses });
    } finally {
      setIsChecking(false);
    }
  };

  const remove = async (isPermanent: boolean) => {
    if (!asking) return;
    try {
      await onRemove(asking.row, isPermanent);
    } finally {
      setAsking(null);
    }
  };

  let archiveDialog: ReactNode = null;
  if (asking) {
    const { row, uses } = asking;
    const isInUse = uses?.hasDependencies ?? false;
    const isPermanent = uses ? !isInUse && !uses.hasAnyReferences : false;
    archiveDialog = isPermanent ? (
      <ConfirmDialog
        icon={Trash2}
        title={`Delete "${row.name}"?`}
        message={`Nothing uses ${row.name}, so it's deleted permanently.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => remove(true)}
        onCancel={() => setAsking(null)}
      />
    ) : (
      <ConfirmDialog
        icon={Archive}
        title={`Archive "${row.name}"?`}
        message={
          isInUse && uses ? (
            <>
              <strong>{row.name}</strong> is {uses.summary.toLowerCase()}. {consequence}
            </>
          ) : (
            consequence
          )
        }
        confirmLabel="Archive"
        variant="danger"
        onConfirm={() => remove(false)}
        onCancel={() => setAsking(null)}
        {...(isInUse && onRename
          ? {
              secondaryConfirmLabel: "Rename instead",
              onSecondaryConfirm: () => {
                setAsking(null);
                requestAnimationFrame(() => onRename(row));
              },
            }
          : {})}
      />
    );
  }

  return { archive, isChecking, archiveDialog };
}
