import type { ReactNode } from "react";

/** The one row of editor buttons at the foot of a People side panel. */
export function StaffPanelFooter({ children }: { children: ReactNode }) {
  return (
    <div className="staff-panel-editor-footer" data-slot="staff-panel-editor-actions">
      {children}
    </div>
  );
}
