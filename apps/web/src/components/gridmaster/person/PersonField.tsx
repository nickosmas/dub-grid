"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One labelled fact on its own line. A missing value reads as `empty` rather than a dash. */
export function PersonField({
  label,
  value,
  empty = "Not recorded",
  tabular = false,
}: {
  label: string;
  value: ReactNode;
  empty?: string;
  tabular?: boolean;
}) {
  const missing = value === null || value === undefined || value === "";
  return (
    <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 py-2.5">
      <dt className="w-full shrink-0 text-[13px] text-[var(--dg-color-text-muted)] sm:w-[168px]">
        {label}
      </dt>
      <dd
        className={cn(
          "m-0 min-w-0 flex-[1_1_150px] break-words text-[14px]",
          missing ? "text-[var(--dg-color-text-muted)]" : "text-[var(--dg-color-text-primary)]",
          tabular && !missing && "dg-tabular-nums",
        )}
      >
        {missing ? empty : value}
      </dd>
    </div>
  );
}

export function PersonFieldGrid({ children }: { children: ReactNode }) {
  return (
    <dl className="m-0 flex flex-col [&>*+*]:border-t [&>*+*]:border-[var(--dg-color-border-light)]">
      {children}
    </dl>
  );
}

/** A card of a person's facts, with its name and what can be done about it above. */
export function PersonSection({
  title,
  prominent = false,
  actions,
  children,
}: {
  title: string;
  /** For a title that says whose or where the card's facts are, not just their kind. */
  prominent?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-2">
        <h2
          className={cn(
            "m-0",
            prominent
              ? "text-[15px] font-semibold text-[var(--dg-color-text-primary)]"
              : "text-[13px] font-medium text-[var(--dg-color-text-muted)]",
          )}
        >
          {title}
        </h2>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <div className="flex flex-col gap-4 rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] px-5 py-3.5">
        {children}
      </div>
    </section>
  );
}

export function PersonSubheading({ children }: { children: ReactNode }) {
  return <h3 className="dg-type-content-group-heading m-0">{children}</h3>;
}
