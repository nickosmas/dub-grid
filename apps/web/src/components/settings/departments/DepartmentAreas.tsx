"use client";

import { useCallback, useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import { capitalizeFirst } from "@dubgrid/domain";
import { withArticle } from "@/lib/organization-words";
import { Button } from "@/components/Button";
import { useSmoothReorder } from "@/hooks/useSmoothReorder";
import { ReorderHandle } from "../EditableList";
import type { AreaDraft } from "./department-drafts";

/** A department's schedule areas inside its open editor. */
export function DepartmentAreas({
  areas,
  errors,
  title,
  noun,
  departmentNoun,
  onChange,
  onAdd,
  onRemove,
}: {
  areas: AreaDraft[];
  errors: Record<number, string | null>;
  /** The organization's own label, such as "Wings". */
  title: string;
  /** One of them, lowercase. */
  noun: string;
  departmentNoun: string;
  onChange: (areas: AreaDraft[]) => void;
  onAdd: () => void;
  /** Archives a saved one; a new one just goes. */
  onRemove: (area: AreaDraft) => void;
}) {
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const shownCount = useRef(areas.length);
  // A row just added takes the keyboard, since its name is what comes next.
  useEffect(() => {
    const added = areas.at(-1);
    if (areas.length > shownCount.current && added) inputs.current.get(added.id)?.focus();
    shownCount.current = areas.length;
  }, [areas]);

  const reorder = useSmoothReorder({
    items: areas,
    enabled: true,
    getId: useCallback((area: AreaDraft) => area.id, []),
    onReorder: (from, to) => {
      const next = [...areas];
      next.splice(to, 0, ...next.splice(from, 1));
      onChange(next);
    },
  });

  if (areas.length === 1) {
    return (
      <div className="dg-area-box dg-area-box--whole">
        <div className="dg-area-box-heading">
          <div className="dg-area-box-title">No separate {title.toLowerCase()}</div>
          <p className="dg-area-box-note">
            The whole {departmentNoun} is one section on the schedule.
          </p>
        </div>
        <Button type="button" onClick={onAdd} className="dg-btn dg-btn-secondary dg-btn-sm">
          Split into {title.toLowerCase()}
        </Button>
      </div>
    );
  }

  const handleKeyDown = (event: KeyboardEvent, area: AreaDraft, index: number) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!area.name.trim()) return;
      const next = areas[index + 1];
      if (next) inputs.current.get(next.id)?.focus();
      else onAdd();
    }
    if (event.key === "Backspace" && !area.name && area.id < 0) {
      event.preventDefault();
      inputs.current.get(areas[index - 1]?.id)?.focus();
      onRemove(area);
    }
  };

  return (
    <div className="dg-area-box">
      <div className="dg-area-box-heading">
        <div className="dg-area-box-title">{title}</div>
        <p className="dg-area-box-note">Each {noun} is its own section on the schedule.</p>
      </div>
      <div className="dg-area-box-rows">
        {areas.length === 0 ? (
          <p className="dg-area-box-note">
            Add {withArticle(noun)} so shifts can be scheduled here.
          </p>
        ) : null}
        {areas.map((area, index) => {
          const motion = reorder.getItemMotion(area);
          const error = errors[area.id];
          return (
            <div
              key={area.id}
              ref={(node) => reorder.setItemNode(area, node)}
              className="dg-settings-reorder-subitem"
              data-dragging={motion.isDragging ? "true" : undefined}
              data-drag-phase={motion.dragPhase ?? undefined}
              data-moving={motion.isMoving ? "true" : undefined}
              style={{ "--dg-settings-reorder-offset": `${motion.offsetY}px` } as CSSProperties}
            >
              <div className="dg-area-box-row">
                <ReorderHandle
                  name={area.name || `new ${noun}`}
                  handleProps={reorder.getHandleProps(index)}
                />
                <input
                  ref={(node) => {
                    if (node) inputs.current.set(area.id, node);
                    else inputs.current.delete(area.id);
                  }}
                  className="dg-input"
                  aria-label={`${capitalizeFirst(noun)} name`}
                  aria-invalid={error ? true : undefined}
                  placeholder={`${capitalizeFirst(noun)} name`}
                  value={area.name}
                  onChange={(event) =>
                    onChange(
                      areas.map((other) =>
                        other.id === area.id ? { ...other, name: event.target.value } : other,
                      ),
                    )
                  }
                  onKeyDown={(event) => handleKeyDown(event, area, index)}
                />
                <Button
                  type="button"
                  onClick={() => onRemove(area)}
                  aria-label={`${area.id < 0 ? "Remove" : "Archive"} ${area.name || `new ${noun}`}`}
                  className={`dg-btn dg-btn-sm ${area.id < 0 ? "dg-btn-secondary" : "dg-btn-danger"}`}
                >
                  {area.id < 0 ? "Remove" : "Archive"}
                </Button>
              </div>
              {error ? (
                <p role="alert" className="dg-area-box-error">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
        <Button type="button" onClick={onAdd} className="dg-btn dg-btn-secondary dg-btn-sm">
          Add {noun}
        </Button>
      </div>
    </div>
  );
}
