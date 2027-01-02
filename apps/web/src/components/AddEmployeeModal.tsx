"use client";

import { useEffect, useRef, useState } from "react";
import { normalizeOptionalStaffEmail, normalizeStaffName } from "@dubgrid/contracts";
import { DEFAULT_ORGANIZATION_LABELS, singularLabelNoun } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import Modal from "@/components/Modal";
import { NewPersonForm } from "@/components/staff/NewPersonForm";
import {
  canInvitePerson,
  describeAddStaffStatus,
  isBlankPerson,
  makeNewPerson,
  newPersonName,
  newPersonNeeds,
  summarizeNewPerson,
  type NewPerson,
} from "@/components/staff/new-staff-people";
import { EDITOR_ACTION_LABELS } from "@/components/ui/editor-action-labels";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import { inviteRoleOptions } from "@/features/employees/client/invite-on-save";
import type { NewStaffInvite } from "@/features/employees/client/new-staff-invites";
import { useClientFeatureFlags } from "@/hooks/useClientFeatureFlags";
import type { AssignableOrganizationRole, Employee, FocusArea, NamedItem } from "@/types";

export type NewEmployeeData = Omit<Employee, "id" | "seniority"> & {
  /** Transient: if set, link this new employee to an existing app-only user after creation. */
  _linkToUserId?: string;
};

interface AddEmployeeModalProps {
  focusAreas: FocusArea[];
  certifications: NamedItem[];
  focusAreaLabel?: string;
  certificationLabel?: string;
  /** Whether this is a Super Admin or Gridmaster, who alone invites Admins and Super Admins. */
  canGrantElevatedRoles?: boolean;
  /** Return the add's promise so the button shows it working. */
  onAdd: (employees: NewEmployeeData[], invites: NewStaffInvite[]) => void | Promise<unknown>;
  /** Named in Gridmaster, where the organization isn't the viewer's own. */
  organizationName?: string;
  onClose: () => void;
}

const toEmployee = (person: NewPerson): NewEmployeeData => ({
  firstName: normalizeStaffName(person.firstName),
  lastName: normalizeStaffName(person.lastName),
  employmentType: person.employmentType,
  certificationId: person.certificationId,
  focusAreaIds: person.focusAreaIds,
  roleIds: [],
  phone: "",
  email: normalizeOptionalStaffEmail(person.email),
  firstDay: person.firstDay || null,
  contactNotes: "",
  status: "active",
  statusChangedAt: null,
  statusNote: "",
  userId: null,
  departmentIds: [],
  deptAdminIds: [],
  version: 0,
});

export default function AddEmployeeModal({
  focusAreas,
  certifications,
  focusAreaLabel = DEFAULT_ORGANIZATION_LABELS.focusArea,
  certificationLabel = "Certification",
  canGrantElevatedRoles = false,
  onAdd,
  organizationName,
  onClose,
}: AddEmployeeModalProps) {
  const roleOptions = inviteRoleOptions(canGrantElevatedRoles);
  const { email: canSendEmail } = useClientFeatureFlags();
  const areaNoun = singularLabelNoun(focusAreaLabel);

  const [people, setPeople] = useState<NewPerson[]>(() => [
    makeNewPerson({ focusAreaIds: focusAreas.slice(0, 1).map(({ id }) => id) }),
  ]);
  const [openKey, setOpenKey] = useState(people[0].key);
  const open = people.find(({ key }) => key === openKey) ?? people[0];

  const firstNameRef = useRef<HTMLInputElement | null>(null);
  const focusedKey = useRef(open.key);
  useEffect(() => {
    if (focusedKey.current === open.key) return;
    focusedKey.current = open.key;
    firstNameRef.current?.focus();
  }, [open.key]);

  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: people.some((person) => !isBlankPerson(person)),
    onDiscard: onClose,
  });

  const entered = people.filter((person) => !isBlankPerson(person));
  const canAdd =
    entered.length > 0 && entered.every((person) => newPersonNeeds(person, areaNoun) === null);
  const invitable = canSendEmail ? people.filter(canInvitePerson) : [];
  const invited = invitable.filter(({ invite }) => invite);
  const isInviteAll = invitable.length > 0 && invited.length === invitable.length;
  const sharedRole: AssignableOrganizationRole | "mixed" = invited.every(
    ({ role }) => role === invited[0].role,
  )
    ? (invited[0]?.role ?? "mixed")
    : "mixed";

  const change = (key: string, patch: Partial<NewPerson>) =>
    setPeople((prev) =>
      prev.map((person) => (person.key === key ? { ...person, ...patch } : person)),
    );
  const changeInvitable = (patch: Partial<NewPerson>, onlyInvited = false) =>
    setPeople((prev) =>
      prev.map((person) =>
        canInvitePerson(person) && (!onlyInvited || person.invite)
          ? { ...person, ...patch }
          : person,
      ),
    );

  const canAddAnother = !isBlankPerson(open) && newPersonNeeds(open, areaNoun) === null;
  const addAnother = () => {
    if (!canAddAnother) return;
    // A form left empty is the next person's; a second one would only pile up.
    const blank = people.find(isBlankPerson);
    if (blank) {
      setOpenKey(blank.key);
      return;
    }
    const next = makeNewPerson({
      focusAreaIds: open.focusAreaIds,
      certificationId: open.certificationId,
      copiedFrom: newPersonName(open),
    });
    setPeople((prev) => [...prev, next]);
    setOpenKey(next.key);
  };

  const remove = (key: string) => {
    const left = people.filter((person) => person.key !== key);
    if (left.length === 0) return;
    setPeople(left);
    if (key === open.key) setOpenKey(left[left.length - 1].key);
    else firstNameRef.current?.focus();
  };

  const handleSubmit = () => {
    if (!canAdd) return;
    return onAdd(
      entered.map(toEmployee),
      invited.map((person) => ({
        email: normalizeOptionalStaffEmail(person.email),
        role: person.role,
        // Only a Super Admin sets an Admin's permissions; the others get the standard set.
        ...(canGrantElevatedRoles && person.role === "admin" && person.adminPermissions
          ? { adminPermissions: { ...person.adminPermissions } }
          : {}),
      })),
    );
  };

  const renderPerson = (person: NewPerson, index: number) => {
    const isOpen = person.key === open.key;
    const name = newPersonName(person);
    const named = person.firstName.trim() || person.lastName.trim() ? name : `person ${index + 1}`;
    const needs = newPersonNeeds(person, areaNoun);
    return (
      <div key={person.key} data-tour={isOpen ? "add-staff-row" : undefined}>
        <div className="dg-add-staff-person">
          {isBlankPerson(person) ? (
            <span className="dg-add-staff-blank-face" aria-hidden="true">
              ?
            </span>
          ) : (
            <PersonAvatar person={{ id: person.key }} name={name} size={32} />
          )}
          <div className="dg-add-staff-person-text">
            <div className="dg-add-staff-person-name">{name}</div>
            {isOpen ? null : needs ? (
              <div className="dg-add-staff-person-line is-missing">Needs {needs}</div>
            ) : (
              <div className="dg-add-staff-person-line">
                {summarizeNewPerson(person, {
                  areas: focusAreas,
                  certifications,
                  certificationLabel,
                  isInvited: invited.includes(person),
                })}
              </div>
            )}
          </div>
          <div className="dg-add-staff-person-actions">
            {isOpen ? null : (
              <Button
                type="button"
                className="dg-btn dg-btn-secondary dg-btn-sm"
                aria-label={`Edit ${named}`}
                onClick={() => setOpenKey(person.key)}
              >
                Edit
              </Button>
            )}
            {people.length > 1 ? (
              <Button
                type="button"
                className="dg-btn dg-btn-secondary dg-btn-sm"
                aria-label={`Remove ${named}`}
                onClick={() => remove(person.key)}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </div>
        {isOpen ? (
          <NewPersonForm
            person={person}
            onChange={(patch) => change(person.key, patch)}
            onNext={addAnother}
            firstNameRef={firstNameRef}
            focusAreas={focusAreas}
            certifications={certifications}
            focusAreaLabel={focusAreaLabel}
            certificationLabel={certificationLabel}
            roleOptions={roleOptions}
            canSetPermissions={canGrantElevatedRoles}
            canSendEmail={canSendEmail}
          />
        ) : null}
      </div>
    );
  };

  return (
    <>
      <Modal
        title={organizationName ? `Add staff to ${organizationName}` : "Add staff"}
        onClose={onClose}
        onRequestClose={requestClose}
        initialFocus={firstNameRef}
        className="dg-add-staff dg-modal--scroll-to-footer"
        footer={
          <div className="dg-add-staff-footer">
            <span role="status" className="dg-add-staff-status">
              {describeAddStaffStatus(people, { areaNoun, invitations: invited.length })}
            </span>
            <div className="dg-add-staff-person-actions">
              <Button
                type="button"
                className="dg-btn dg-btn-secondary"
                onClick={() => {
                  if (requestClose()) onClose();
                }}
              >
                {EDITOR_ACTION_LABELS.cancel}
              </Button>
              <Button
                type="button"
                data-tour="add-staff-submit"
                className="dg-btn dg-btn-primary"
                disabled={!canAdd}
                onClick={handleSubmit}
              >
                {entered.length === 0
                  ? "Add person"
                  : `Add ${entered.length} ${entered.length === 1 ? "person" : "people"}`}
              </Button>
            </div>
          </div>
        }
      >
        <div data-tour="add-staff">
          {invitable.length > 1 ? (
            <div className="dg-add-staff-everyone">
              <label className="dg-add-staff-check">
                <input
                  type="checkbox"
                  className="dg-checkbox"
                  checked={isInviteAll}
                  onChange={() => changeInvitable({ invite: !isInviteAll })}
                />
                Invite everyone with an email
              </label>
              {roleOptions.length > 1 && invited.length > 1 ? (
                <div className="dg-add-staff-everyone-role">
                  <span className="dg-editor-field-label">Access role for everyone invited</span>
                  <CustomSelect<AssignableOrganizationRole | "mixed">
                    ariaLabel="Access role for everyone invited"
                    value={sharedRole}
                    options={roleOptions}
                    placeholder="Mixed"
                    onChange={(role) => {
                      if (role !== "mixed") changeInvitable({ role }, true);
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="dg-add-staff-people">{people.map(renderPerson)}</div>
          <div className="dg-add-staff-another">
            <Button
              type="button"
              className="dg-btn dg-btn-secondary"
              disabled={!canAddAnother}
              onClick={addAnother}
            >
              Add another person
            </Button>
          </div>
        </div>
      </Modal>
      {unsavedChangesDialog}
    </>
  );
}
