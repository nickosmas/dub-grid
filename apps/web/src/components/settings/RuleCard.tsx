import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SectionCard } from "./shared";

/** One setting: its name and what it does now, with its control at the right. */
export function RuleRow({
  title,
  description,
  htmlFor,
  wraps = true,
  children,
}: {
  title: string;
  description?: string;
  htmlFor: string;
  /** Puts the control under the words on a phone; a switch stays beside them. */
  wraps?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-schedule-rule-row className={cn("dg-rule-row", wraps && "dg-rule-row--wraps")}>
      <div className="dg-rule-row-text">
        <label htmlFor={htmlFor} className="dg-rule-row-title">
          {title}
        </label>
        {description ? <p className="dg-rule-row-description">{description}</p> : null}
      </div>
      <div className="dg-rule-row-control">{children}</div>
    </div>
  );
}

/** Settings that belong together, under one title. */
export function RuleCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SectionCard noPadding>
      <div className="dg-card-header-bar">
        <h2 className="dg-card-title">{title}</h2>
      </div>
      <div className="dg-rule-list">{children}</div>
    </SectionCard>
  );
}
