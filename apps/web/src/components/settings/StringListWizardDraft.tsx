"use client";

import React, { useState, useRef, useMemo, useCallback, useEffect, useLayoutEffect } from "react";
import { toast } from "sonner";
import { singularLabel } from "@dubgrid/domain";
import type { NamedItem } from "@/types";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { useNavigationGuard } from "@/components/NavigationGuardProvider";
import { useRegisterWizardEditor } from "@/components/onboarding/WizardModeContext";
import { useSmoothReorder } from "@/hooks/useSmoothReorder";
import {
  getCodeError,
  getLineTextError,
  normalizeCode,
  normalizeLineText,
} from "@/lib/form-validation";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { getCompactNamedItemLabel } from "@/lib/utils";
import { ReorderHandle } from "./EditableList";
import { getAdaptiveSettingsTableLayout } from "./settings-table-layout";
import type { StringListSettingsProps } from "./StringListSettings";
import { useArchiveRow } from "./useArchiveRow";

/**
 * The list as the setup wizard edits it: one draft of every row, saved with the
 * rest of the step by its Continue button.
 */
export default function StringListWizardDraft({
  label,
  items,
  onSave,
  addLabel,
  canEdit = true,
  hideAbbr = false,
  onCheckDependencies,
  archiveConsequence = "It stays on past schedules but can't be picked for anything new.",
  showScheduleRoleToggle = false,
}: StringListSettingsProps) {
  const [local, setLocal] = useState<NamedItem[]>(items);
  const [pendingHardDeleteIds, setPendingHardDeleteIds] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [showCompactLabelControls, setShowCompactLabelControls] = useState(false);
  const hideAbbrFields = hideAbbr && !showCompactLabelControls;

  // Wizard mode: when the persisted `items` prop changes (typically because we
  // just saved this list), resync the local draft so its IDs match the server.
  // Without this, the next saveAll would see negative temp IDs vs real IDs and
  // report isDirty=true, causing a retry-after-failure to re-run the save with
  // a stale snapshot that hard-deletes the rows we just created.
  const itemsRef = useRef(items);
  useEffect(() => {
    if (itemsRef.current === items) return;
    itemsRef.current = items;
    setLocal(items);
  }, [items]);
  const nextTmpId = useRef(-1);
  const nameRefs = useRef<Map<number, HTMLTextAreaElement>>(new Map());
  const abbrRefs = useRef<Map<number, HTMLInputElement>>(new Map());

  // Clean comparison: ignore empty uncommitted rows
  const nonEmpty = useCallback((list: NamedItem[]) => list.filter((it) => it.name.trim()), []);
  const rowErrors = useMemo(
    () =>
      local.map((item) => ({
        name:
          item.name.trim().length > 0
            ? getLineTextError(item.name, {
                label: "Name",
                maxLength: 80,
                required: true,
                disallowUrl: true,
              })
            : null,
        abbr:
          !hideAbbrFields && item.abbr.trim().length > 0
            ? getCodeError(item.abbr, {
                label: "Abbreviation",
                maxLength: 20,
              })
            : null,
      })),
    [hideAbbrFields, local],
  );
  const duplicateName = useMemo(() => {
    const normalizedNames = local
      .map((item, index) => {
        if (rowErrors[index]?.name) {
          return "";
        }
        return item.name.trim().replace(/\s+/g, " ").toLowerCase();
      })
      .filter(Boolean);
    const duplicate = normalizedNames.find(
      (name, index) => normalizedNames.indexOf(name) !== index,
    );
    return duplicate ? `Duplicate name: "${duplicate}"` : null;
  }, [local, rowErrors]);
  const hasValidationErrors =
    rowErrors.some((row) => row.name || row.abbr) || Boolean(duplicateName);
  const isDirty = useMemo(
    () => JSON.stringify(nonEmpty(local)) !== JSON.stringify(items),
    [local, items, nonEmpty],
  );

  const handleReorder = useCallback((sourceIdx: number, dropIdx: number) => {
    if (sourceIdx === dropIdx) return;

    setLocal((current) => {
      if (sourceIdx < 0 || sourceIdx >= current.length || dropIdx < 0 || dropIdx > current.length) {
        return current;
      }

      const list = [...current];
      const [item] = list.splice(sourceIdx, 1);
      if (!item) return current;
      list.splice(Math.min(dropIdx, list.length), 0, item);
      return list;
    });
  }, []);

  const reorder = useSmoothReorder({
    items: local,
    enabled: true,
    getId: useCallback((item: NamedItem) => item.id, []),
    onReorder: handleReorder,
  });

  const lastSaveErrorRef = useRef<unknown>(null);

  const handleSave = async () => {
    lastSaveErrorRef.current = null;
    if (hasValidationErrors) {
      lastSaveErrorRef.current = new Error("Validation errors prevent save.");
      setError(
        rowErrors.find((row) => row.name || row.abbr)?.name ??
          rowErrors.find((row) => row.name || row.abbr)?.abbr ??
          duplicateName ??
          "Fix the invalid items and try again.",
      );
      return;
    }

    const cleaned = nonEmpty(local).map((it, i) => ({
      ...it,
      name: normalizeLineText(it.name, {
        label: "Name",
        maxLength: 80,
        required: true,
        disallowUrl: true,
      }),
      abbr:
        normalizeCode(it.abbr, {
          label: "Abbreviation",
          maxLength: 20,
        }) || getCompactNamedItemLabel(it),
      isScheduleRole: showScheduleRoleToggle ? (it.isScheduleRole ?? true) : it.isScheduleRole,
      sortOrder: i,
    }));

    // Unique by name, matching the DB index.
    const keys = cleaned.map((it) => it.name.toLowerCase());
    const dupes = keys.filter((k, i) => k && keys.indexOf(k) !== i);
    if (dupes.length > 0) {
      const dupeName = dupes[0];
      lastSaveErrorRef.current = new Error(`Duplicate name: "${dupeName}"`);
      setError(`Duplicate name: "${dupeName}"`);
      return;
    }

    setError(null);
    try {
      await onSave(cleaned, Array.from(pendingHardDeleteIds));
      setPendingHardDeleteIds(new Set());
    } catch (err) {
      lastSaveErrorRef.current = err;
      toast.error(formatClientErrorMessage(err, `Couldn't save ${label.toLowerCase()}.`));
    }
  };

  useNavigationGuard(`string-list:${label}`, { isDirty: () => isDirty });

  useRegisterWizardEditor(
    `string-list:${label}`,
    {
      isDirty: () => isDirty,
      hasErrors: () => hasValidationErrors,
      save: async () => {
        await handleSave();
        if (lastSaveErrorRef.current) throw lastSaveErrorRef.current;
      },
    },
    canEdit,
  );

  const addRow = useCallback(() => {
    const id = nextTmpId.current--;
    setLocal((prev) => [
      ...prev,
      {
        id,
        orgId: "",
        name: "",
        abbr: "",
        isScheduleRole: showScheduleRoleToggle ? true : undefined,
        sortOrder: prev.length,
        departmentId: null,
      },
    ]);
    requestAnimationFrame(() => {
      nameRefs.current.get(id)?.focus();
    });
  }, [showScheduleRoleToggle]);

  const handleRemove = (i: number, hard: boolean) => {
    const item = local[i];
    setLocal((prev) => prev.filter((_, idx) => idx !== i));
    if (hard && item && item.id > 0) {
      setPendingHardDeleteIds((prev) => {
        const next = new Set(prev);
        next.add(item.id);
        return next;
      });
    }
  };

  const { archive, archiveDialog } = useArchiveRow<NamedItem>({
    onCheck: onCheckDependencies ? (item) => onCheckDependencies(item.id) : undefined,
    consequence: archiveConsequence,
    onRemove: async (item, isPermanent) =>
      handleRemove(
        local.findIndex((candidate) => candidate.id === item.id),
        isPermanent,
      ),
    onRename: (item) => {
      nameRefs.current.get(item.id)?.focus();
      nameRefs.current.get(item.id)?.select();
    },
  });

  const handleDeleteClick = (i: number) => {
    const item = local[i];
    // A row that was never saved has nothing to check.
    if (item.id <= 0) handleRemove(i, false);
    else return archive(item);
  };

  const handleItemChange = (i: number, field: "name" | "abbr", value: string) => {
    setLocal((prev) => prev.map((item, idx) => (idx === i ? { ...item, [field]: value } : item)));
  };

  const handleNameKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    item: NamedItem,
    idx: number,
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (hideAbbrFields) {
        if (!item.name.trim()) return;
        if (idx < local.length - 1) {
          nameRefs.current.get(local[idx + 1].id)?.focus();
        } else {
          addRow();
        }
      } else {
        abbrRefs.current.get(item.id)?.focus();
      }
    }
  };

  const handleAbbrKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    item: NamedItem,
    idx: number,
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!item.name.trim() && !item.abbr.trim()) return;
      if (idx < local.length - 1) {
        nameRefs.current.get(local[idx + 1].id)?.focus();
      } else {
        addRow();
      }
    }
  };

  const handleNameBackspace = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    item: NamedItem,
    idx: number,
  ) => {
    if (e.key === "Backspace" && !item.name && !item.abbr && item.id < 0) {
      e.preventDefault();
      handleRemove(idx, false);
      if (idx > 0) {
        const prevId = local[idx - 1].id;
        requestAnimationFrame(() => {
          if (hideAbbrFields) {
            nameRefs.current.get(prevId)?.focus();
          } else {
            abbrRefs.current.get(prevId)?.focus();
          }
        });
      }
    }
  };

  // ── Input style ────────────────────────────────────────────────────────────
  const fieldStyle: React.CSSProperties = {
    width: "100%",
    padding: "7px 10px",
    fontSize: "var(--dg-fs-label)",
    fontWeight: 500,
    border: "1px solid var(--dg-color-border)",
    borderRadius: "var(--dg-radius-sm)",
    background: "var(--dg-color-field)",
    color: "var(--dg-color-text-primary)",
    outline: "none",
    transition:
      "border-color var(--dg-duration-fast) ease, box-shadow var(--dg-duration-fast) ease",
  };

  const addBtnClass = "dg-btn dg-btn-dashed dg-btn-sm";

  const useCompactRoleColumns = showScheduleRoleToggle;
  const tableColumns = useMemo(() => {
    const columns = [
      {
        header: hideAbbrFields ? "Name" : "Full name",
        values: local.map((item) => item.name),
        minWidth: 220,
        maxWidth: 360,
      },
    ];

    if (!hideAbbrFields) {
      columns.push({
        header: "Abbreviation",
        values: local.map((item) => item.abbr),
        minWidth: 120,
        maxWidth: 180,
      });
    }
    if (showScheduleRoleToggle) {
      columns.push({
        header: "Can limit jobs",
        values: ["Yes", "No"],
        minWidth: 170,
        maxWidth: 200,
      });
    }
    return columns;
  }, [hideAbbrFields, local, showScheduleRoleToggle]);
  // Each column at its minimum, with the gaps and row padding: the narrowest
  // the table reads well, which a phone scrolls to rather than squeezes.
  const tableMinWidth =
    tableColumns.reduce((total, column) => total + column.minWidth, 0) +
    Math.max(0, tableColumns.length - 1) * 16 +
    32;
  const tableLayout = useMemo(
    () =>
      getAdaptiveSettingsTableLayout({
        columns: tableColumns,
        isEditing: true,
        availableWidth: 1120,
      }),
    [tableColumns],
  );
  const gridCols = tableLayout.gridTemplateColumns;

  useLayoutEffect(() => {
    for (const field of nameRefs.current.values()) {
      const borderHeight = field.offsetHeight - field.clientHeight;
      field.style.height = "0px";
      field.style.height = `${Math.max(36, field.scrollHeight + borderHeight)}px`;
    }
  }, [gridCols, local]);

  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {hideAbbr && canEdit ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "10px 16px",
            borderBottom: "1px solid var(--dg-color-border-light)",
          }}
        >
          <span />
          <Button
            type="button"
            aria-expanded={showCompactLabelControls}
            onClick={() => setShowCompactLabelControls((current) => !current)}
            className="dg-btn dg-btn-secondary dg-btn-sm"
          >
            {showCompactLabelControls ? "Hide abbreviations" : "Edit abbreviations"}
          </Button>
        </div>
      ) : null}
      {/* Table */}
      <div className="dg-settings-table-scroll">
        <div
          data-compact-role-table={useCompactRoleColumns ? "true" : undefined}
          data-settings-table-layout="adaptive"
          data-settings-table-mode="edit"
          style={
            {
              width: "100%",
              maxWidth: tableLayout.maxWidth,
              "--dg-settings-table-min": `${tableMinWidth}px`,
            } as React.CSSProperties
          }
        >
          {/* Column headers */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: gridCols,
              padding: "8px 16px",
              gap: 16,
              alignItems: "start",
              borderBottom: "1px solid var(--dg-color-border-light)",
            }}
          >
            {[
              "",
              hideAbbrFields ? "Name" : "Full name",
              ...(hideAbbrFields ? [] : ["Abbreviation"]),
              ...(showScheduleRoleToggle ? ["Can limit jobs"] : []),
              "",
            ].map((h, i) => (
              <div
                key={i}
                style={{
                  fontSize: "var(--dg-type-table-heading-size)",
                  fontWeight: "var(--dg-type-table-heading-weight)",
                  color: "var(--dg-type-table-heading-color)",
                  letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
                  lineHeight: "var(--dg-type-table-heading-line-height)",
                }}
              >
                {h}
              </div>
            ))}
          </div>

          {/* Item rows */}
          {local.map((item, i) => {
            const motion = reorder.getItemMotion(item);
            const currentErrors = rowErrors[i] ?? { name: null, abbr: null };
            return (
              <div
                key={item.id}
                ref={(node) => reorder.setItemNode(item, node)}
                className="dg-settings-reorder-item"
                data-dragging={motion.isDragging ? "true" : undefined}
                data-drag-phase={motion.dragPhase ?? undefined}
                data-moving={motion.isMoving ? "true" : undefined}
                style={
                  {
                    "--dg-settings-reorder-offset": `${motion.offsetY}px`,
                    display: "grid",
                    gridTemplateColumns: gridCols,
                    padding: "10px 16px",
                    gap: 16,
                    alignItems: "start",
                    borderBottom:
                      i < local.length - 1 ? "1px solid var(--dg-color-border-light)" : "none",
                    cursor: "grab",
                    userSelect: "none",
                  } as React.CSSProperties
                }
              >
                <ReorderHandle name={item.name || label} handleProps={reorder.getHandleProps(i)} />

                <div>
                  <textarea
                    ref={(el) => {
                      if (el) nameRefs.current.set(item.id, el);
                      else nameRefs.current.delete(item.id);
                    }}
                    rows={1}
                    value={item.name}
                    onChange={(e) => handleItemChange(i, "name", e.target.value)}
                    onKeyDown={(e) => {
                      handleNameBackspace(e, item, i);
                      handleNameKeyDown(e, item, i);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    draggable={false}
                    placeholder="Full name"
                    aria-label={`Name of ${item.name || "new item"}`}
                    style={{
                      ...fieldStyle,
                      minHeight: 36,
                      lineHeight: 1.4,
                      resize: "none",
                      overflowY: "hidden",
                      whiteSpace: "pre-wrap",
                      overflowWrap: "anywhere",
                      ...(currentErrors.name ? { borderColor: "var(--dg-color-danger)" } : {}),
                    }}
                  />
                  {currentErrors.name ? (
                    <div
                      role="alert"
                      style={{
                        marginTop: 4,
                        fontSize: "var(--dg-fs-footnote)",
                        color: "var(--dg-color-danger-text)",
                      }}
                    >
                      {currentErrors.name}
                    </div>
                  ) : null}
                </div>
                {!hideAbbrFields && (
                  <div>
                    <input
                      ref={(el) => {
                        if (el) abbrRefs.current.set(item.id, el);
                        else abbrRefs.current.delete(item.id);
                      }}
                      value={item.abbr}
                      onChange={(e) => handleItemChange(i, "abbr", e.target.value)}
                      onKeyDown={(e) => handleAbbrKeyDown(e, item, i)}
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      draggable={false}
                      placeholder="Abbreviation"
                      aria-label={`Abbreviation for ${item.name || "new item"}`}
                      style={{
                        ...fieldStyle,
                        fontWeight: 600,
                        ...(currentErrors.abbr ? { borderColor: "var(--dg-color-danger)" } : {}),
                      }}
                    />
                    {currentErrors.abbr ? (
                      <div
                        role="alert"
                        style={{
                          marginTop: 4,
                          fontSize: "var(--dg-fs-footnote)",
                          color: "var(--dg-color-danger-text)",
                        }}
                      >
                        {currentErrors.abbr}
                      </div>
                    ) : null}
                    {hideAbbr ? (
                      <Button
                        type="button"
                        disabled={!item.abbr.trim()}
                        onClick={() => handleItemChange(i, "abbr", "")}
                        className="dg-btn dg-btn-ghost dg-btn-sm"
                        style={{
                          marginTop: 4,
                          opacity: item.abbr.trim() ? undefined : 0.7,
                        }}
                      >
                        {item.abbr.trim()
                          ? "Use automatic"
                          : `Using automatic: ${getCompactNamedItemLabel(item)}`}
                      </Button>
                    ) : null}
                  </div>
                )}

                {showScheduleRoleToggle && (
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 10,
                      fontSize: "var(--dg-fs-label)",
                      color: "var(--dg-color-text-secondary)",
                      cursor: "pointer",
                      userSelect: "none",
                    }}
                    onClick={(event) => event.stopPropagation()}
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      className="dg-checkbox"
                      checked={item.isScheduleRole ?? true}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setLocal((prev) =>
                          prev.map((candidate, idx) =>
                            idx === i ? { ...candidate, isScheduleRole: checked } : candidate,
                          ),
                        );
                      }}
                      draggable={false}
                    />
                    <span className="sr-only">Can limit jobs</span>
                  </label>
                )}

                <Button
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => handleDeleteClick(i)}
                  className="dg-btn dg-btn-danger dg-btn-sm"
                >
                  {item.id <= 0 ? "Delete" : "Archive"}
                </Button>
              </div>
            );
          })}

          <div style={{ padding: "8px 16px 12px" }}>
            <Button onClick={addRow} className={addBtnClass} style={{ width: "100%" }}>
              Add {addLabel ?? singularLabel(label)}
            </Button>
          </div>
        </div>
      </div>

      {(duplicateName || error) && (
        <Banner tone="danger" className="mt-3">
          <span className="whitespace-pre-wrap break-words">{duplicateName ?? error}</span>
        </Banner>
      )}

      {archiveDialog}
    </div>
  );
}
