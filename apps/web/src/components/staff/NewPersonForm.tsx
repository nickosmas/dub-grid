"use client";

import { useId, type ReactNode, type Ref } from "react";
import {
  FIRST_DAY_FIELD_HINT,
  PLANNED_START_MAX_DAYS,
  capitalizeFirst,
  singularLabelNoun,
} from "@dubgrid/domain";
import CustomSelect from "@/components/CustomSelect";
import { InviteOptionBox } from "@/components/staff/InviteOptionBox";
import CalendarDatePicker from "@/components/ui/calendar-date-picker";
import { SelectableTag } from "@/components/ui/selectable-tag";
import type { InviteRoleOption } from "@/features/employees/client/invite-on-save";
import { OUTAGE_REASONS } from "@/lib/feature-outage";
import { addDays, cn, formatDateKey } from "@/lib/utils";
import type { FocusArea, NamedItem } from "@/types";
import {
  canInvitePerson,
  describeCopied,
  newPersonErrors,
  type NewPerson,
} from "./new-staff-people";

interface NewPersonFormProps {
  person: NewPerson;
  onChange: (patch: Partial<NewPerson>) => void;
  /** Enter in a name field moves on to the next person. */
  onNext: () => void;
  firstNameRef: Ref<HTMLInputElement>;
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  focusAreaLabel: string;
  certificationLabel: string;
  roleOptions: InviteRoleOption[];
  /** Only a Super Admin or Gridmaster sets an Admin's permissions. */
  canSetPermissions: boolean;
  canSendEmail: boolean;
}

function Field({
  id,
  label,
  isRequired = false,
  hint,
  error,
  width,
  children,
}: {
  id: string;
  label: string;
  isRequired?: boolean;
  hint?: string;
  error?: string | null;
  width?: "wide" | "full";
  children: ReactNode;
}) {
  return (
    <div className={cn("dg-add-staff-field", width && `is-${width}`)}>
      <label htmlFor={id} className="dg-editor-field-label">
        {label}
        {isRequired ? <span className="dg-add-staff-required"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-note`} role="alert" className="dg-editor-field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-note`} className="dg-editor-field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The open person's fields in the Add staff popup. */
export function NewPersonForm({
  person,
  onChange,
  onNext,
  firstNameRef,
  focusAreas,
  certifications,
  focusAreaLabel,
  certificationLabel,
  roleOptions,
  canSetPermissions,
  canSendEmail,
}: NewPersonFormProps) {
  const id = useId();
  const errors = newPersonErrors(person, singularLabelNoun(focusAreaLabel));
  const certificationTitle = capitalizeFirst(singularLabelNoun(certificationLabel));
  const copied = describeCopied(person, { focusAreaLabel, certificationLabel });

  const toggleArea = (areaId: number) =>
    onChange({
      copiedFrom: null,
      focusAreaIds: person.focusAreaIds.includes(areaId)
        ? person.focusAreaIds.filter((chosen) => chosen !== areaId)
        : [...person.focusAreaIds, areaId],
    });

  const nameField = (key: "firstName" | "lastName", label: string, placeholder: string) => (
    <Field id={`${id}-${key}`} label={label} isRequired error={errors[key]}>
      <input
        id={`${id}-${key}`}
        ref={key === "firstName" ? firstNameRef : undefined}
        className="dg-input"
        data-field={key === "firstName" ? "first-name" : "last-name"}
        value={person[key]}
        onChange={(event) => onChange({ [key]: event.target.value })}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onNext();
        }}
        placeholder={placeholder}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${id}-${key}-note` : undefined}
      />
    </Field>
  );

  return (
    <div className="dg-add-staff-form">
      <div className="dg-add-staff-fields">
        {nameField("firstName", "First name", "Jane")}
        {nameField("lastName", "Last name", "Smith")}
      </div>

      <div className="dg-add-staff-fields dg-add-staff-section">
        <h3 className="dg-add-staff-heading">Work</h3>
        <div className="dg-add-staff-field is-full">
          <span id={`${id}-areas`} className="dg-editor-field-label">
            {focusAreaLabel}
            <span className="dg-add-staff-required"> *</span>
          </span>
          <div role="group" aria-labelledby={`${id}-areas`} className="dg-add-staff-tags">
            {focusAreas.map((area) => (
              <SelectableTag
                key={area.id}
                selected={person.focusAreaIds.includes(area.id)}
                onClick={() => toggleArea(area.id)}
              >
                {area.name}
              </SelectableTag>
            ))}
          </div>
          {errors.focusAreaIds ? (
            <p role="alert" className="dg-editor-field-error">
              {errors.focusAreaIds}
            </p>
          ) : null}
        </div>
        <Field id={`${id}-certification`} label={certificationTitle} width="wide">
          <CustomSelect
            id={`${id}-certification`}
            ariaLabel={certificationTitle}
            value={person.certificationId === null ? "" : String(person.certificationId)}
            options={[
              { value: "", label: "None" },
              ...certifications.map(({ id: value, name, abbr }) => ({
                value: String(value),
                label: name !== abbr ? `${name} (${abbr})` : name,
              })),
            ]}
            onChange={(value) =>
              onChange({ certificationId: value ? Number(value) : null, copiedFrom: null })
            }
            style={{ width: "100%" }}
          />
        </Field>
        <Field id={`${id}-employment`} label="Employment">
          <CustomSelect
            id={`${id}-employment`}
            ariaLabel="Employment"
            value={person.employmentType}
            options={[
              { value: "full_time", label: "Full-time" },
              { value: "part_time", label: "Part-time" },
            ]}
            onChange={(employmentType) => onChange({ employmentType })}
            style={{ width: "100%" }}
          />
        </Field>
        <Field
          id={`${id}-first-day`}
          label="First day"
          hint={
            person.firstDay
              ? FIRST_DAY_FIELD_HINT
              : "Optional. Empty means they can be scheduled now."
          }
        >
          <CalendarDatePicker
            id={`${id}-first-day`}
            label="First day"
            value={person.firstDay}
            onChange={(firstDay) => onChange({ firstDay })}
            placeholder="Not set"
            minDate={formatDateKey(new Date())}
            maxDate={formatDateKey(addDays(new Date(), PLANNED_START_MAX_DAYS))}
            allowClear
          />
        </Field>
        {copied ? <p className="dg-add-staff-copied">{copied}</p> : null}
      </div>

      <div className="dg-add-staff-fields dg-add-staff-section">
        <h3 className="dg-add-staff-heading">App access</h3>
        <Field
          id={`${id}-email`}
          label="Email"
          width="full"
          hint="Optional. You can add one and invite them later."
          error={errors.email}
        >
          <input
            id={`${id}-email`}
            className="dg-input"
            type="email"
            data-tour="add-staff-email"
            value={person.email}
            onChange={(event) => onChange({ email: event.target.value })}
            placeholder="name@example.com"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={`${id}-email-note`}
          />
        </Field>
        {canInvitePerson(person) ? (
          <div className="dg-add-staff-field is-full">
            <InviteOptionBox
              plain
              label="Invite to the app"
              checked={canSendEmail && person.invite}
              onCheckedChange={(invite) => onChange({ invite })}
              disabled={!canSendEmail}
              note={canSendEmail ? null : OUTAGE_REASONS.invite}
              role={{
                value: person.role,
                options: roleOptions,
                onChange: (role) => onChange({ role }),
              }}
              permissions={
                canSetPermissions && person.role === "admin"
                  ? {
                      value: person.adminPermissions,
                      onChange: (adminPermissions) => onChange({ adminPermissions }),
                    }
                  : undefined
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
