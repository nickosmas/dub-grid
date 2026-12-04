"use client";

import type { ReactNode } from "react";
import { getAvatarTypography } from "@dubgrid/design-tokens";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { AccessInsignia } from "@/components/staff/AccessInsignia";
import {
  ContactLine,
  WorkCard,
  type PersonHeaderWork,
} from "@/components/staff-detail/PersonHeaderDetails";
import { StatusMarkIcon } from "@/components/staff-detail/StatusMarkIcon";
import { useAvatarTone } from "@/hooks/useAvatarTone";
import { getInitials } from "@/lib/utils";
import type { Employee, OrganizationRole } from "@/types";

interface ProfileHeaderProps {
  name: string;
  avatarSeed: string;
  orgRole: OrganizationRole | null;
  /** Their staff record, for the status icon and Work card; null for a Gridmaster. */
  employee: Employee | null;
  /** Under the name when there is no Work card: "Gridmaster", or their departments. */
  subtitle: string;
  /** Null when they aren't on the schedule. */
  work: PersonHeaderWork | null;
  email: string | null;
  phone: string | null;
  actions?: ReactNode;
}

/** The staff page's header, for your own profile. */
export function ProfileHeader({
  name,
  avatarSeed,
  orgRole,
  employee,
  subtitle,
  work,
  email,
  phone,
  actions,
}: ProfileHeaderProps) {
  const avatarTone = useAvatarTone(avatarSeed, employee?.avatarColor);

  return (
    <header className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="h-16 w-16 shrink-0">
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
              {employee ? <StatusMarkIcon person={employee} size={20} /> : null}
            </div>
            {!work && subtitle ? (
              <p className="m-0 mt-1 text-[15px] text-[var(--dg-color-text-secondary)]">
                {subtitle}
              </p>
            ) : null}
            <ContactLine email={email} phone={phone} linkEmail={false} />
          </div>
        </div>

        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>

      {work && employee ? <WorkCard work={work} employmentType={employee.employmentType} /> : null}
    </header>
  );
}
