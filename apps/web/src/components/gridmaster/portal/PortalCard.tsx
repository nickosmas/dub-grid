"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/Button";
import { cn } from "@/lib/utils";

export type FactTone = "neutral" | "warning" | "danger";

const TONE_TEXT: Record<FactTone, string> = {
  neutral: "",
  warning: "text-[var(--dg-color-warning-text)]",
  danger: "text-[var(--dg-color-danger-text)]",
};

/** One card of rows, with its name and any action that belongs to all of it above. */
export function PortalCard({
  title,
  actions,
  children,
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      {title || actions ? (
        <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-[15px] font-semibold text-[var(--dg-color-text-primary)]">
            {title}
          </h2>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] [&>*+*]:border-t [&>*+*]:border-[var(--dg-color-border-light)]">
        {children}
      </div>
    </section>
  );
}

/** One fact: its name, what it is, and what can be done about it on the same line. */
export function FactRow({
  label,
  tone = "neutral",
  actions,
  children,
}: {
  label: string;
  tone?: FactTone;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-[52px] flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-2.5">
      <span className="w-full shrink-0 text-[13px] text-[var(--dg-color-text-muted)] sm:w-[168px]">
        {label}
      </span>
      <div
        className={cn(
          "dg-tabular-nums min-w-0 flex-[1_1_150px] break-words text-[14px] text-[var(--dg-color-text-primary)]",
          TONE_TEXT[tone],
        )}
      >
        {children}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

/** One thing in a list. It opens as a whole, or carries its own buttons, never both. */
export function PortalRow({
  title,
  subtitle,
  meta,
  tone = "neutral",
  avatar,
  onOpen,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  tone?: FactTone;
  avatar?: ReactNode;
  onOpen?: () => void;
  actions?: ReactNode;
}) {
  const content = (
    <>
      {avatar}
      <span className="min-w-0 flex-[1_1_180px]">
        <span className="block break-words text-[14px] font-semibold text-[var(--dg-color-text-primary)]">
          {title}
        </span>
        {subtitle ? (
          <span
            className={cn(
              "block break-words text-[13px] text-[var(--dg-color-text-muted)]",
              TONE_TEXT[tone],
            )}
          >
            {subtitle}
          </span>
        ) : null}
      </span>
      {meta ? (
        <span className="dg-tabular-nums text-[13px] text-[var(--dg-color-text-muted)]">
          {meta}
        </span>
      ) : null}
    </>
  );
  const layout = "flex w-full items-center gap-3.5 px-5 py-3 text-left";
  if (onOpen) {
    return (
      <Button
        onClick={onOpen}
        className={cn(
          layout,
          "cursor-pointer bg-transparent transition-colors hover:bg-[var(--dg-color-bg-secondary)]",
        )}
      >
        {content}
      </Button>
    );
  }
  return (
    <div className={cn(layout, actions && "flex-wrap")}>
      {content}
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function PortalEmptyRow({ children }: { children: ReactNode }) {
  return (
    <div className="px-5 py-7 text-center text-[14px] text-[var(--dg-color-text-muted)]">
      {children}
    </div>
  );
}

export function PortalLoadingRows({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="px-5 py-3.5">
          <div className="dg-skeleton h-4 w-2/5" />
        </div>
      ))}
    </div>
  );
}

/** A page's title, who or what it is about, and its one main action. */
export function PortalHeading({
  title,
  subtitle,
  avatar,
  actions,
  onBack,
}: {
  title: string;
  subtitle?: ReactNode;
  avatar?: ReactNode;
  actions?: ReactNode;
  onBack?: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {onBack ? (
        <Button
          onClick={onBack}
          className="cursor-pointer self-start bg-transparent text-[14px] text-[var(--dg-color-link)] hover:underline"
        >
          Back
        </Button>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-3.5">
          {avatar}
          <div className="min-w-0">
            <h1 className="m-0 break-words text-[length:var(--dg-fs-card-title)] leading-tight font-semibold text-[var(--dg-color-text-primary)]">
              {title}
            </h1>
            {subtitle ? (
              <p className="m-0 mt-1 break-words text-[14px] text-[var(--dg-color-text-muted)]">
                {subtitle}
              </p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

/** What ends or takes away sits last on a page. */
export function PortalFoot({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}
