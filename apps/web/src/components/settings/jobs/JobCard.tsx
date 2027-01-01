import type { ReactNode } from "react";

/** One of the page's cards: its heading, then rows that reach its edges and pad themselves. */
export function JobCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="dg-edit-list dg-job-card">
      <div className="dg-card-header-bar dg-job-card-head">
        <div className="min-w-0">
          <div className="dg-card-title">{title}</div>
          <div className="dg-card-description">{description}</div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </div>
  );
}
