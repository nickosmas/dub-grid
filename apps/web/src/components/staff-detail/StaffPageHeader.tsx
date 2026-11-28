"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { Briefcase, ChevronLeft, Clock, Layers, Mail, Phone, type LucideIcon } from "lucide-react";
import { getAvatarTypography, resolveAvatarSeed } from "@dubgrid/design-tokens";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { AccessInsignia } from "@/components/staff/AccessInsignia";
import { useAvatarTone } from "@/hooks/useAvatarTone";
import { getEmployeeDisplayName, getInitials } from "@/lib/utils";
import type { Employee, OrganizationRole } from "@/types";
import { StatusMarkIcon } from "./StatusMarkIcon";

/** How many focus areas show before the rest fold into "+N more". */
const VISIBLE_FOCUS_AREAS = 2;

export interface StaffPageHeaderWork {
  roles: string[];
  focusAreas: string[];
  /** The organization's own terms. */
  roleLabel: string;
  focusAreaLabel: string;
}

interface StaffPageHeaderProps {
  employee: Employee;
  /** The membership's role, or the one a pending invitation will grant. */
  orgRole: OrganizationRole | null;
  /** Null for management-only people, who have no schedule fields. */
  work: StaffPageHeaderWork | null;
  /** Previous and next person, beside the back link. */
  pager?: ReactNode;
  actions?: ReactNode;
}

/** Who this is and how to reach them, their work in one card, and the page's actions. */
export function StaffPageHeader({ employee, orgRole, work, pager, actions }: StaffPageHeaderProps) {
  const name = getEmployeeDisplayName(employee);
  const avatarTone = useAvatarTone(resolveAvatarSeed(employee));
  const faded = employee.status === "removed";

  return (
    <header className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/people"
          className="inline-flex w-fit items-center gap-1.5 text-[length:var(--dg-type-navigation-size)] font-medium text-[var(--dg-type-navigation-color)] transition-colors hover:text-[var(--dg-color-text-secondary)]"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Back to People
        </Link>
        {pager}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className={`h-16 w-16 shrink-0 ${faded ? "opacity-50" : ""}`}>
            <AvatarFallback
              style={{
                ...getAvatarTypography(64),
                background: avatarTone.backgroundColor,
                border: `1px solid ${avatarTone.borderColor}`,
                color: avatarTone.textColor,
              }}
            >
              {getInitials(name)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <h1 className="min-w-0 text-[length:var(--dg-type-page-title-size)] font-bold leading-[var(--dg-type-page-title-line-height)] tracking-tight text-[var(--dg-color-text-primary)]">
                {name}
              </h1>
              <AccessInsignia orgRole={orgRole} size="lg" />
              <StatusMarkIcon person={employee} size={20} />
            </div>
            <ContactLine email={employee.email} phone={employee.phone} />
          </div>
        </div>

        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      {work ? <WorkCard work={work} employmentType={employee.employmentType} /> : null}
    </header>
  );
}

function ContactLine({ email, phone }: { email?: string | null; phone?: string | null }) {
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
          <a
            href={`mailto:${email}`}
            className="text-[var(--dg-color-link)] no-underline [overflow-wrap:anywhere] hover:underline"
          >
            {email}
          </a>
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

function WorkCard({
  work,
  employmentType,
}: {
  work: StaffPageHeaderWork;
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
      <span className="min-w-0 truncate">{shown.join(", ")}</span>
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
