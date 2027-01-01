"use client";

import { useRef, useState, type ReactNode } from "react";
import { Briefcase, Clock, Layers, Mail, Phone, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent } from "@/components/ui/popover";
import type { Employee } from "@/types";

/** How many focus areas show before the rest fold into "+N more". */
const VISIBLE_FOCUS_AREAS = 2;

export interface PersonHeaderWork {
  roles: string[];
  focusAreas: string[];
  /** The organization's own terms. */
  roleLabel: string;
  focusAreaLabel: string;
}

/** Email and phone under a person's name. Your own email isn't a mail link. */
export function ContactLine({
  email,
  phone,
  linkEmail = true,
}: {
  email?: string | null;
  phone?: string | null;
  linkEmail?: boolean;
}) {
  if (!email && !phone) return null;
  return (
    <ul
      aria-label="Contact"
      className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 text-[14px] text-[var(--dg-color-text-secondary)] sm:flex-row sm:flex-wrap sm:gap-x-5"
    >
      {email ? (
        <li className="flex min-w-0 items-center gap-1.5">
          <Mail
            className="h-[15px] w-[15px] shrink-0 text-[var(--dg-color-text-faint)]"
            aria-label="Email"
          />
          {linkEmail ? (
            <a
              href={`mailto:${email}`}
              className="text-[var(--dg-color-link)] no-underline [overflow-wrap:anywhere] hover:underline"
            >
              {email}
            </a>
          ) : (
            <span className="[overflow-wrap:anywhere]">{email}</span>
          )}
        </li>
      ) : null}
      {phone ? (
        <li className="flex items-center gap-1.5">
          <Phone
            className="h-[15px] w-[15px] shrink-0 text-[var(--dg-color-text-faint)]"
            aria-label="Phone"
          />
          <span className="dg-tabular-nums">{phone}</span>
        </li>
      ) : null}
    </ul>
  );
}

/** Roles, focus areas and employment type in one line under a name. */
export function WorkLine({
  work,
  employmentType,
}: {
  work: PersonHeaderWork;
  employmentType: Employee["employmentType"];
}) {
  const parts = [
    { label: work.roleLabel, text: work.roles.join(", ") },
    { label: work.focusAreaLabel, text: work.focusAreas.join(", ") },
    {
      label: "Employment",
      text: employmentType ? (employmentType === "part_time" ? "Part-time" : "Full-time") : "",
    },
  ].filter((part) => part.text);
  if (parts.length === 0) return null;
  return (
    <p
      data-slot="person-work-line"
      className="m-0 mt-1 text-[14px] text-[var(--dg-color-text-secondary)] [overflow-wrap:anywhere]"
    >
      {parts.map((part, index) => (
        <span key={part.label}>
          {index > 0 ? <span aria-hidden="true"> · </span> : null}
          <span className="sr-only">{`${part.label}: `}</span>
          {part.text}
        </span>
      ))}
    </p>
  );
}

/** Roles, focus areas and employment type in one labeled card. */
export function WorkCard({
  work,
  employmentType,
}: {
  work: PersonHeaderWork;
  employmentType: Employee["employmentType"];
}) {
  const employment = employmentType
    ? employmentType === "part_time"
      ? "Part-time"
      : "Full-time"
    : null;

  return (
    <dl
      aria-label="Work"
      className="m-0 grid grid-cols-2 rounded-[var(--dg-radius-xl)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]"
    >
      <WorkField icon={Briefcase} label={work.roleLabel}>
        {work.roles.length > 0 ? work.roles.join(", ") : <None />}
      </WorkField>
      <WorkField
        icon={Layers}
        label={work.focusAreaLabel}
        className="order-last col-span-2 border-t border-[var(--dg-color-border-subtle)] sm:order-none sm:col-span-1 sm:border-l sm:border-t-0"
      >
        <FocusAreaList names={work.focusAreas} label={work.focusAreaLabel} />
      </WorkField>
      <WorkField
        icon={Clock}
        label="Employment"
        className="border-l border-[var(--dg-color-border-subtle)]"
      >
        {employment ?? <None />}
      </WorkField>
    </dl>
  );
}

function WorkField({
  icon: Icon,
  label,
  className = "",
  children,
}: {
  icon: LucideIcon;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 px-4 py-3 sm:px-5 sm:py-3.5 ${className}`}>
      <dt className="dg-type-field-title flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {label}
      </dt>
      <dd className="m-0 mt-1.5 text-[14px] font-medium text-[var(--dg-color-text-primary)]">
        {children}
      </dd>
    </div>
  );
}

function None() {
  return <span className="font-normal text-[var(--dg-color-text-faint)]">None</span>;
}

function FocusAreaList({ names, label }: { names: string[]; label: string }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);

  if (names.length === 0) return <None />;
  const shown = names.slice(0, VISIBLE_FOCUS_AREAS);
  const hidden = names.length - shown.length;

  return (
    <span className="flex min-w-0 items-center gap-2">
      <span className="min-w-0 [overflow-wrap:anywhere]">{shown.join(", ")}</span>
      {hidden > 0 ? (
        <>
          <button
            ref={anchorRef}
            type="button"
            aria-expanded={open}
            aria-label={`Show all ${names.length} ${label}`}
            onClick={() => setOpen((current) => !current)}
            className="dg-tabular-nums h-[22px] shrink-0 rounded-full bg-[var(--dg-color-surface-alt)] px-2 text-[12px] font-medium text-[var(--dg-color-text-secondary)] transition-colors hover:bg-[var(--dg-color-surface-hover)]"
          >
            +{hidden} more
          </button>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverContent
              anchor={anchorRef}
              align="start"
              side="bottom"
              sideOffset={6}
              collisionPadding={12}
              className="dg-menu min-w-[200px] px-3 py-2.5"
            >
              <div className="dg-type-field-title mb-1.5">{label}</div>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[14px] text-[var(--dg-color-text-primary)]">
                {names.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        </>
      ) : null}
    </span>
  );
}
