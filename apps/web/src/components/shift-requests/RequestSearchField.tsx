"use client";

import { Search } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import type { RequestSearchSuggestions } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import type { StaffOption } from "@/components/StaffMultiSelect";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SearchClearButton, clearSearchOnEscape } from "@/components/ui/search-clear";

interface RequestSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** What to offer before anything is typed. */
  suggestions: RequestSearchSuggestions;
  /** Where the suggested people's colors come from. */
  staff: readonly StaffOption[];
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2.5">
      <h3 className="m-0 text-[length:var(--dg-fs-footnote)] font-semibold text-[var(--dg-color-text-secondary)]">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Chips({ labels, onPick }: { labels: string[]; onPick: (label: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {labels.map((label) => (
        <Button
          key={label}
          type="button"
          onClick={() => onPick(label)}
          className="h-8 cursor-pointer rounded-full border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] px-3 text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-primary)] hover:bg-[var(--dg-color-surface-hover)]"
        >
          {label}
        </Button>
      ))}
    </div>
  );
}

/**
 * The panel's one search. Before anything is typed it offers days, kinds and
 * people that would find something, each filling the field when picked.
 */
export function RequestSearchField({
  value,
  onChange,
  suggestions,
  staff,
}: RequestSearchFieldProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const { when, kinds, people } = suggestions;
  const offers = when.length + kinds.length + people.length > 0;
  const showOffers = open && value === "" && offers;

  const clear = () => {
    onChange("");
    setOpen(false);
  };
  const pick = (search: string) => {
    onChange(search);
    setOpen(false);
    inputRef.current?.focus();
  };
  const isInside = (node: EventTarget | null) =>
    node instanceof Node && Boolean(rootRef.current?.contains(node));

  return (
    <div
      ref={rootRef}
      className="dg-activity-search z-[3]"
      onBlur={(event) => {
        if (!isInside(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !showOffers) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }}
    >
      <span className="dg-activity-search-icon">
        <Search size={14} />
      </span>
      <input
        ref={inputRef}
        type="text"
        className="dg-input"
        placeholder="Search by name, date or shift"
        aria-label="Search requests"
        maxLength={100}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={(event) => {
          if (!isInside(event.relatedTarget)) setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={clearSearchOnEscape(clear)}
      />
      {value && <SearchClearButton onClear={clear} />}
      {showOffers ? (
        <div
          role="group"
          aria-label="Search suggestions"
          // Keeps focus in the field, so a press here doesn't close it first.
          onMouseDown={(event) => event.preventDefault()}
          className="dg-menu absolute inset-x-0 top-full mt-1.5 flex max-h-[60vh] flex-col gap-4 overflow-y-auto p-4!"
        >
          {when.length > 0 ? (
            <Row title="When">
              <Chips labels={when} onPick={pick} />
            </Row>
          ) : null}
          {kinds.length > 0 ? (
            <Row title="Kind">
              <Chips labels={kinds} onPick={pick} />
            </Row>
          ) : null}
          {people.length > 0 ? (
            <Row title="People">
              <div className="flex flex-col">
                {people.map(({ employeeId, name, count }) => {
                  const known = staff.find(({ id }) => id === employeeId);
                  return (
                    <Button
                      key={employeeId}
                      type="button"
                      onClick={() => pick(name)}
                      className="-mx-2 flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 text-left text-[var(--dg-color-text-primary)] hover:bg-[var(--dg-color-surface-hover)]"
                    >
                      <PersonAvatar person={known ?? { id: employeeId }} name={name} size={26} />
                      <span className="min-w-0 flex-1 [overflow-wrap:anywhere] text-[length:var(--dg-fs-label)] font-medium">
                        {name}
                      </span>
                      <span className="dg-tabular-nums text-[length:var(--dg-fs-footnote)] text-[var(--dg-color-text-muted)]">
                        {count.toLocaleString("en-US")} waiting on you
                      </span>
                    </Button>
                  );
                })}
              </div>
            </Row>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
