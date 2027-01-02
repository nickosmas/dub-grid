"use client";

import { createContext, useContext, type HTMLAttributes } from "react";
import type { ShiftDragData } from "../DraggableShift";
import type { ScheduleGridDropPreview } from "./model";

/** People who can't take the work being dragged or just copied; null when there is none. */
export const CannotTakeContext = createContext<ReadonlySet<string> | null>(null);

export const DropPreviewContext = createContext<ScheduleGridDropPreview | null>(null);

/**
 * A person's row. It reads who can't take the work from context, so picking a
 * shift up marks the rows without rendering every cell in them again.
 */
export function StaffRow({ empId, ...props }: { empId: string } & HTMLAttributes<HTMLDivElement>) {
  const cannotTake = useContext(CannotTakeContext)?.has(empId);
  return <div {...props} role="row" data-cannot-take={cannotTake ? "true" : undefined} />;
}

/** The shift under the pointer, with what dropping it here would do. */
export function DraggedShift({ drag }: { drag: ShiftDragData }) {
  const preview = useContext(DropPreviewContext);
  return (
    <div
      className="dg-dragged-shift"
      data-blocked={preview?.blocked ? "true" : undefined}
      style={{
        background: drag.pillColor,
        color: drag.pillText,
        border: `1px solid ${drag.pillText}20`,
      }}
    >
      {drag.label}
      {preview && preview.lines.length > 0 ? (
        <span className="dg-dragged-shift__hint">
          {preview.lines.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </span>
      ) : null}
    </div>
  );
}
