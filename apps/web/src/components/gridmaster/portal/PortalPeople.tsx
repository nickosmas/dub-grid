"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchGridmasterUsers, searchGridmasterStaff } from "@/features/gridmaster/client";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { OrganizationCounts } from "@/features/gridmaster/organization-summary";
import { queryKeys } from "@/lib/query-keys";
import type { PlatformUser } from "@/types";
import { daysAgo, timeOf } from "./labels";
import { usePortal, type PeopleView } from "./navigation";
import { ByOrganization } from "./ByOrganization";
import { PortalHeading } from "./PortalCard";
import { MIN_FIND_LENGTH, accountName, useSettled } from "./PortalFind";
import { CellText, PortalTable, type TableColumn } from "./PortalTable";
import type { TableFilter, TableView } from "./table-rows";

const ACCOUNT_STATES = ["Active", "Never signed in", "Deactivated", "Terminated", "No account"];

export interface PersonRow {
  key: string;
  name: string;
  email: string | null;
  /** Null for an account in no organization. */
  organization: { id: string; name: string } | null;
  role: string | null;
  account: string;
  lastSignInAt: string | null;
  userId: string | null;
  employeeId: string | null;
}

/** One person can stand on several rows, one for each organization. */
const personOf = (row: PersonRow) => row.userId ?? row.key;

/** An account in each organization it belongs to, with its role there. */
export function accountRows(user: PlatformUser): PersonRow[] {
  const person = {
    name: accountName(user),
    email: user.email,
    account: user.terminatedAt
      ? "Terminated"
      : user.deactivatedAt
        ? "Deactivated"
        : user.lastSignInAt
          ? "Active"
          : "Never signed in",
    lastSignInAt: user.lastSignInAt,
    userId: user.id,
    employeeId: null,
  };
  const memberships = user.memberships ?? [];
  if (memberships.length === 0) {
    return [{ ...person, key: user.id, organization: null, role: null }];
  }
  return memberships.map(({ orgId, orgName, orgRole }) => ({
    ...person,
    key: `${user.id}-${orgId}`,
    organization: { id: orgId, name: orgName },
    role: formatOrganizationRoleLabel(orgRole),
  }));
}

const MEMBERSHIP = [
  { value: "some", label: "In an organization" },
  { value: "none", label: "In no organization" },
];
const membershipOf = (row: PersonRow) => (row.organization ? "some" : "none");

const VIEWS: TableView<PersonRow, PeopleView>[] = [
  { value: "all", label: "All" },
  {
    value: "admins",
    label: "Admins",
    match: (row) => row.role === "Admin" || row.role === "Super Admin",
  },
  { value: "never", label: "Never signed in", match: (row) => row.account === "Never signed in" },
  {
    value: "blocked",
    label: "Blocked",
    match: (row) => row.account === "Deactivated" || row.account === "Terminated",
  },
];

const TONES: Record<string, "success" | "danger" | "neutral"> = {
  Active: "success",
  Deactivated: "danger",
  Terminated: "danger",
};

const NAME: TableColumn<PersonRow> = {
  id: "name",
  label: "Name",
  cell: (row) => (
    <span className="flex min-w-0 items-center gap-2.5">
      <PersonAvatar
        person={{ id: row.userId ?? row.employeeId ?? row.key, userId: row.userId }}
        name={row.name}
        size={28}
      />
      <CellText title={row.name} detail={row.email === row.name ? null : row.email} />
    </span>
  ),
  sortBy: (row) => row.name,
};

const organizationColumn = (choose: (orgId: string) => void): TableColumn<PersonRow> => ({
  id: "organization",
  label: "Organization",
  cell: ({ organization }) =>
    organization ? (
      <Button
        className="dg-table-row-link whitespace-normal! text-[var(--dg-color-brand-text)]! hover:underline"
        onClick={() => choose(organization.id)}
      >
        {organization.name}
      </Button>
    ) : (
      "None"
    ),
  sortBy: (row) => row.organization?.name ?? null,
});

const REST: TableColumn<PersonRow>[] = [
  {
    id: "role",
    label: "Role",
    cell: (row) => <span className="whitespace-nowrap">{row.role ?? "None"}</span>,
    sortBy: (row) => row.role,
    from: "lg",
  },
  {
    id: "account",
    label: "Account",
    cell: (row) => <StatusPill tone={TONES[row.account] ?? "neutral"}>{row.account}</StatusPill>,
    sortBy: (row) => row.account,
    from: "sm",
  },
  {
    id: "signin",
    label: "Last signed in",
    cell: (row) => <span className="whitespace-nowrap">{daysAgo(row.lastSignInAt)}</span>,
    sortBy: (row) => timeOf(row.lastSignInAt),
    startsDescending: true,
    from: "lg",
  },
];

/** How many people each organization has among some rows, and how many there are in all. */
export function countPeople(rows: readonly PersonRow[]): OrganizationCounts {
  const everyone = new Set<string>();
  const byOrganization = new Map<string, Set<string>>();
  for (const row of rows) {
    const person = personOf(row);
    everyone.add(person);
    if (!row.organization) continue;
    const members = byOrganization.get(row.organization.id) ?? new Set();
    byOrganization.set(row.organization.id, members.add(person));
  }
  return {
    total: everyone.size,
    byOrganization: Object.fromEntries(
      [...byOrganization].map(([orgId, members]) => [orgId, members.size]),
    ),
  };
}

/** Everyone with an account, by organization; a search also finds staff who never got one. */
export default function PortalPeople({
  view = "all",
  orgId,
}: {
  view?: PeopleView;
  /** The one organization shown, or every one of them. */
  orgId?: string;
}) {
  const { can, go, switchTo } = usePortal();
  const [term, setTerm] = useState("");
  const query = useSettled(term.trim().toLowerCase());
  const findsStaff = can("people.record.read");
  const accounts = useQuery({
    queryKey: queryKeys.gridmaster.allUsers(),
    queryFn: fetchGridmasterUsers,
    staleTime: 30_000,
  });
  const staff = useQuery({
    queryKey: queryKeys.gridmaster.staffSearch(query),
    queryFn: () => searchGridmasterStaff(query).then((result) => result.staff),
    enabled: findsStaff && query.length >= MIN_FIND_LENGTH,
    staleTime: 30_000,
  });
  const failure = accounts.error ?? staff.error;
  const withoutAccount = term.trim().length >= MIN_FIND_LENGTH ? (staff.data ?? []) : [];
  const everyone: PersonRow[] = [
    ...(accounts.data?.users ?? [])
      .filter((user) => user.platformRole !== "gridmaster")
      .flatMap(accountRows),
    ...withoutAccount.map((person) => ({
      key: person.employeeId,
      name: person.name || "No name yet",
      email: null,
      organization: { id: person.orgId, name: person.orgName },
      role: null,
      account: "No account",
      lastSignInAt: null,
      userId: null,
      employeeId: person.employeeId,
    })),
  ];
  const choose = (next: string | undefined) => switchTo({ page: "people", view, orgId: next });
  const options = (values: (string | null)[]) =>
    [...new Set(values.filter((value): value is string => value !== null))]
      .sort()
      .map((value) => ({ value, label: value }));
  const filters: TableFilter<PersonRow>[] = [
    {
      id: "role",
      label: "Role",
      options: options(everyone.map((row) => row.role)),
      read: (row) => (row.role ? [row.role] : []),
    },
    {
      id: "account",
      label: "Account",
      options: ACCOUNT_STATES.filter((state) => everyone.some((row) => row.account === state)).map(
        (state) => ({ value: state, label: state }),
      ),
      read: (row) => [row.account],
    },
    {
      id: "membership",
      label: "Organization",
      options: MEMBERSHIP.filter(({ value }) =>
        everyone.some((row) => membershipOf(row) === value),
      ),
      read: (row) => [membershipOf(row)],
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PortalHeading
        title="People"
        subtitle={findsStaff ? "Search to find staff who don't have an account." : undefined}
      />
      {failure ? (
        <Banner tone="danger">
          {formatClientErrorMessage(failure, "Couldn't load people. Refresh and try again.")}
        </Banner>
      ) : null}
      <PortalTable<PersonRow, PeopleView>
        label="People"
        one="person"
        many="people"
        columns={orgId ? [NAME, ...REST] : [NAME, organizationColumn(choose), ...REST]}
        rows={everyone}
        only={orgId ? { key: orgId, match: (row) => row.organization?.id === orgId } : undefined}
        around={(table, found) => (
          <ByOrganization
            orgId={orgId}
            onChange={choose}
            counts={accounts.data ? countPeople(found) : null}
            noun={["person", "people"]}
          >
            {table}
          </ByOrganization>
        )}
        rowKey={(row) => row.key}
        onOpen={(row) => () =>
          go({
            page: "person",
            target: row.userId
              ? { kind: "user", userId: row.userId }
              : { kind: "staff", employeeId: row.employeeId! },
            orgId: row.organization?.id,
          })
        }
        loading={accounts.isLoading}
        searching={staff.isLoading}
        startSort={{ id: "name", direction: "asc" }}
        views={VIEWS}
        view={view}
        onView={(next) => switchTo({ page: "people", view: next, orgId })}
        searchLabel={orgId ? "Name or email" : "Name, email or organization"}
        searchOf={(row) =>
          // The server already matched these by name, which may be spelled another way.
          row.employeeId ? [query, row.name] : [row.name, row.email, row.organization?.name]
        }
        term={term}
        onTerm={setTerm}
        filters={filters}
        countOf={personOf}
        empty="No people"
      />
    </div>
  );
}
