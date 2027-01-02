"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/Button";

/**
 * A titled part of the job editor that folds. Open, the line under its title
 * says how to use it; folded, the line says what is chosen there.
 */
export function EditorSection({
  title,
  help,
  summary,
  children,
}: {
  title: string;
  help: string;
  summary: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const panelId = useId();

  return (
    <section className="dg-job-section">
      <Button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
        className="dg-job-section-head"
      >
        <span className="dg-job-section-words">
          <span className="dg-type-content-group-heading">{title}</span>
          <span className="dg-job-section-line">{open ? help : summary}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className="dg-job-section-chevron" />
      </Button>
      <div id={panelId} hidden={!open} className="dg-job-section-body">
        {children}
      </div>
    </section>
  );
}

/** The blue words beside a list's name that choose all of it, or none. */
export function SelectAllButton({
  allSelected,
  noun,
  disabled,
  onClick,
}: {
  allSelected: boolean;
  /** What the list holds, in lower case and the plural. */
  noun: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const label = allSelected ? "Clear all" : "Select all";
  return (
    <Button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={`${label} ${noun}`}
      className="dg-job-link"
    >
      {label}
    </Button>
  );
}
