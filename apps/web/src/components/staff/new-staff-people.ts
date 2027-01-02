import { getOptionalStaffEmailError, getStaffNameError } from "@dubgrid/contracts";
import {
  ORG_ROLE_LABELS,
  capitalizeFirst,
  pluralLabelNoun,
  singularLabelNoun,
} from "@dubgrid/domain";
import type { AdminPermissions, AssignableOrganizationRole, Employee } from "@/types";

/** One person being entered in the Add staff popup. */
export interface NewPerson {
  key: string;
  firstName: string;
  lastName: string;
  email: string;
  employmentType: NonNullable<Employee["employmentType"]>;
  certificationId: number | null;
  focusAreaIds: number[];
  /** Their first day (YYYY-MM-DD, 51g4), or empty for none. */
  firstDay: string;
  /** Send them an invite to the app; only possible with an email. */
  invite: boolean;
  role: AssignableOrganizationRole;
  adminPermissions: AdminPermissions | null;
  /** Whose areas and certification this form still carries. */
  copiedFrom: string | null;
}

export type NewPersonErrors = Record<
  "firstName" | "lastName" | "email" | "focusAreaIds",
  string | null
>;

export function makeNewPerson(
  start: Partial<Pick<NewPerson, "certificationId" | "focusAreaIds" | "copiedFrom">> = {},
): NewPerson {
  return {
    key: Math.random().toString(36).slice(2),
    firstName: "",
    lastName: "",
    email: "",
    employmentType: "full_time",
    certificationId: null,
    focusAreaIds: [],
    firstDay: "",
    invite: true,
    role: "user",
    adminPermissions: null,
    copiedFrom: null,
    ...start,
  };
}

/** The name as typed so far, or "New person". */
export function newPersonName(person: NewPerson): string {
  return `${person.firstName.trim()} ${person.lastName.trim()}`.trim() || "New person";
}

/** Nothing typed: the form is ignored when adding, and never worth a question. */
export function isBlankPerson(person: NewPerson): boolean {
  return !person.firstName.trim() && !person.lastName.trim() && !person.email.trim();
}

export function newPersonErrors(person: NewPerson, areaNoun: string): NewPersonErrors {
  return {
    firstName: person.firstName.trim() ? getStaffNameError(person.firstName, "First name") : null,
    lastName: person.lastName.trim() ? getStaffNameError(person.lastName, "Last name") : null,
    email: getOptionalStaffEmailError(person.email),
    focusAreaIds:
      person.focusAreaIds.length === 0 && !isBlankPerson(person)
        ? `Select at least one ${areaNoun}`
        : null,
  };
}

// "an area" but "a unit", one of the names an organization can give its areas.
const withArticle = (noun: string) => `${/^(?!uni)[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`;

const listed = (parts: string[]) =>
  parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;

/** What stops this person from being added, such as "a last name and a wing", or null. */
export function newPersonNeeds(person: NewPerson, areaNoun: string): string | null {
  const errors = newPersonErrors(person, areaNoun);
  const needs: string[] = [];
  if (!person.firstName.trim()) needs.push("a first name");
  else if (errors.firstName) needs.push("a valid first name");
  if (!person.lastName.trim()) needs.push("a last name");
  else if (errors.lastName) needs.push("a valid last name");
  if (person.focusAreaIds.length === 0) needs.push(withArticle(areaNoun));
  if (errors.email) needs.push("a valid email");
  return needs.length > 0 ? listed(needs) : null;
}

/** An email they can be invited at. */
export function canInvitePerson(person: NewPerson): boolean {
  return Boolean(person.email.trim()) && !getOptionalStaffEmailError(person.email);
}

/** The line under a person already entered. */
export function summarizeNewPerson(
  person: NewPerson,
  facts: {
    areas: { id: number; name: string }[];
    certifications: { id: number; name: string }[];
    certificationLabel: string;
    isInvited: boolean;
  },
): string {
  const certification = facts.certifications.find(({ id }) => id === person.certificationId);
  return [
    facts.areas
      .filter(({ id }) => person.focusAreaIds.includes(id))
      .map(({ name }) => name)
      .join(", "),
    certification?.name ?? `No ${singularLabelNoun(facts.certificationLabel)}`,
    person.employmentType === "part_time" ? "Part-time" : "Full-time",
    facts.isInvited ? `Invite as ${ORG_ROLE_LABELS[person.role]}` : "No invitation",
  ].join(" · ");
}

/** Says what the next person's form started with, or null once it was changed. */
export function describeCopied(
  person: NewPerson,
  labels: { focusAreaLabel: string; certificationLabel: string },
): string | null {
  if (!person.copiedFrom) return null;
  const areas = capitalizeFirst(pluralLabelNoun(labels.focusAreaLabel));
  const copied =
    person.certificationId === null
      ? areas
      : `${areas} and ${singularLabelNoun(labels.certificationLabel)}`;
  return `${copied} copied from ${person.copiedFrom}.`;
}

/** The line beside the buttons: what is missing, or how many invitations go out. */
export function describeAddStaffStatus(
  people: NewPerson[],
  { areaNoun, invitations }: { areaNoun: string; invitations: number },
): string {
  const entered = people.filter((person) => !isBlankPerson(person));
  if (entered.length === 0) {
    return people.every(({ focusAreaIds }) => focusAreaIds.length === 0)
      ? `Enter a name and choose ${withArticle(areaNoun)}.`
      : "Enter a first and last name.";
  }
  for (const person of entered) {
    const needs = newPersonNeeds(person, areaNoun);
    if (needs) return `${newPersonName(person)} needs ${needs}.`;
  }
  if (invitations === 0) return "No invitations will be sent.";
  return `We'll email ${invitations} ${invitations === 1 ? "invitation" : "invitations"}.`;
}
