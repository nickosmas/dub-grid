"use client";

import type { ReactNode } from "react";
import DisplayMode from "@/components/settings/DisplayMode";
import { DefaultShiftCard, DefaultShiftToggle } from "@/components/settings/Jobs";
import ScheduleRules from "@/components/settings/ScheduleRules";
import type { AbsenceType, JobDefinition, Organization, ShiftCategory } from "@/types";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex w-full max-w-[1120px] flex-col gap-3">
      <h2 className="text-base font-semibold text-[var(--dg-color-text-primary)]">{title}</h2>
      {children}
    </section>
  );
}

/**
 * The organization's rules, on the same cards its own Settings use, so a new
 * setting there is here too.
 */
export function SettingsTab({
  organization,
  absenceTypes,
  shiftCategories,
  jobs,
  onOrgUpdated,
}: {
  organization: Organization;
  absenceTypes: AbsenceType[];
  shiftCategories: ShiftCategory[];
  jobs: JobDefinition[];
  onOrgUpdated: (updated: Organization) => void;
}) {
  return (
    <div className="flex flex-col gap-8">
      <Section title="Schedule rules">
        <ScheduleRules
          organization={organization}
          absenceTypes={absenceTypes}
          onOrganizationSave={onOrgUpdated}
        />
        <DefaultShiftCard
          toggle={
            <DefaultShiftToggle
              organization={organization}
              onOrganizationSave={onOrgUpdated}
              disabled={false}
            />
          }
        >
          {null}
        </DefaultShiftCard>
      </Section>
      <Section title="Display">
        <DisplayMode
          organization={organization}
          shiftCategories={shiftCategories.filter((shift) => !shift.archivedAt)}
          jobs={jobs.filter((job) => !job.archivedAt)}
          onSave={onOrgUpdated}
        />
      </Section>
    </div>
  );
}
