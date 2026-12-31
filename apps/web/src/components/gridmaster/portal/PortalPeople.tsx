"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import {
  fetchDeletedAccounts,
  fetchGridmasterUsers,
  searchGridmasterStaff,
} from "@/features/gridmaster/client";
import type { DeletedAccount, UnusedAccount } from "@/features/gridmaster/deleted-accounts";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import type { OrganizationCounts } from "@/features/gridmaster/organization-summary";
import { queryKeys } from "@/lib/query-keys";
import type { PlatformUser } from "@/types";
import { daysAgo, timeOf } from "./labels";
import { PEOPLE_GROUPS, usePortal, type PeopleGroup, type PeopleView } from "./navigation";
import { DeleteAccounts } from "./DeleteAccounts";
import { ByOrganization } from "./ByOrganization";
import { PortalHeading } from "./PortalCard";
import { MIN_FIND_LENGTH, accountName, useSettled } from "./PortalFind";
import { CellText, PortalTable, type TableColumn } from "./PortalTable";
import type { TableFilter, TableView } from "./table-rows";

const ACCOUNT_STATES = [
  "Active",
  "Never signed in",
  "Deactivated",
  "Terminated",
  "No account",
  "Deleted",
];

export interface PersonRow {
  key: string;
  name: string;
  email: string | null;
  /** The one they are in, or with a group, the one they left or were invited to. */
  organization: { id: string; name: string } | null;
  /** Set when this row isn't a place in an organization today. */
  group: PeopleGroup | null;
  leftAt: string | null;
  role: string | null;
  account: string;
  lastSignInAt: string | null;
  userId: string | null;
  employeeId: string | null;
  /** Set when nobody can use the account. */
  unused?: UnusedAccount | null;
  deleted?: DeletedAccount;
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
    unused: user.unused ?? null,
  };
  const memberships = (user.memberships ?? []).map(({ orgId, orgName, orgRole }) => ({
    ...person,
    key: `${user.id}-${orgId}`,
    organization: { id: orgId, name: orgName },
    role: formatOrganizationRoleLabel(orgRole),
    group: null,
    leftAt: null,
  }));
  const past = (user.pastMemberships ?? []).map(({ orgId, orgName, orgRole, leftAt }) => ({
    ...person,
    key: `${user.id}-${orgId}-left`,
    organization: { id: orgId, name: orgName },
    role: formatOrganizationRoleLabel(orgRole),
    group: user.terminatedAt ? ("terminated" as const) : ("left" as const),
    leftAt,
  }));
  if (memberships.length + past.length > 0) return [...memberships, ...past];
  return [
    {
      ...person,
      key: user.id,
      organization: user.invitedTo
        ? { id: user.invitedTo.orgId, name: user.invitedTo.orgName }
        : null,
      role: null,
      group: user.terminatedAt ? "terminated" : user.formerTeam ? "former-team" : "never-joined",
      leftAt: null,
    },
  ];
}

/** What is kept of a deleted account, on one row however many organizations it had. */
export function deletedRow(account: DeletedAccount): PersonRow {
  return {
    key: `${account.userId}-deleted`,
    name:
      [account.firstName, account.lastName].filter(Boolean).join(" ") ||
      account.email ||
      "Unnamed person",
    email: account.email,
    organization: null,
    group: "deleted",
    leftAt: null,
    role: null,
    account: "Deleted",
    lastSignInAt: account.lastSignInAt,
    userId: account.userId,
    employeeId: null,
    deleted: account,
  };
}

const GROUP_LABELS: Record<PeopleGroup, string> = {
  left: "Left an organization",
  "never-joined": "Never joined",
  "former-team": "Former DubGrid team",
  terminated: "Terminated",
  deleted: "Deleted",
};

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

const ROLE: TableColumn<PersonRow> = {
  id: "role",
  label: "Role",
  cell: (row) => <span className="whitespace-nowrap">{row.role ?? "None"}</span>,
  sortBy: (row) => row.role,
  from: "lg",
};

const formatDay = (value: string) =>
  new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/** Where someone was, or was invited to. Not a link: they aren't in its list. */
const pastColumns = (group: PeopleGroup): TableColumn<PersonRow>[] =>
  group === "former-team"
    ? []
    : [
        {
          id: "organization",
          label: group === "never-joined" ? "Invited to" : "Was at",
          cell: (row) => row.organization?.name ?? "None",
          sortBy: (row) => row.organization?.name ?? null,
        },
        ...(group === "never-joined"
          ? []
          : [
              ROLE,
              {
                id: "left",
                label: "Left",
                cell: (row: PersonRow) => (
                  <span className="whitespace-nowrap">
                    {row.leftAt ? formatDay(row.leftAt) : "None"}
                  </span>
                ),
                sortBy: (row: PersonRow) => timeOf(row.leftAt),
                startsDescending: true,
              },
            ]),
      ];

const DUE: TableColumn<PersonRow> = {
  id: "due",
  label: "Due for deletion",
  cell: ({ unused }) => (
    <span className="whitespace-nowrap">
      {!unused?.dueOn
        ? "Not due"
        : Date.parse(unused.dueOn) <= Date.now()
          ? "Now"
          : formatDay(unused.dueOn)}
    </span>
  ),
  sortBy: (row) => timeOf(row.unused?.dueOn ?? null),
  from: "md",
};

const DELETED: TableColumn<PersonRow>[] = [
  {
    id: "organizations",
    label: "Was at",
    cell: ({ deleted }) =>
      deleted?.organizations.map(({ orgName }) => orgName).join(", ") ||
      (deleted?.teamRoles.length ? "DubGrid team" : "None"),
    sortBy: (row) => row.deleted?.organizations[0]?.orgName ?? null,
    from: "sm",
  },
  {
    id: "deleted",
    label: "Deleted",
    cell: ({ deleted }) => (
      <span className="whitespace-nowrap">{deleted ? formatDay(deleted.deletedAt) : "None"}</span>
    ),
    sortBy: (row) => timeOf(row.deleted?.deletedAt ?? null),
    startsDescending: true,
  },
  {
    id: "reason",
    label: "Reason",
    cell: ({ deleted }) => deleted?.reason ?? "None",
    from: "lg",
  },
];

const REST: TableColumn<PersonRow>[] = [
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
    if (!row.organization || row.group) continue;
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
  group,
}: {
  view?: PeopleView;
  /** The one organization shown, or every one of them. */
  orgId?: string;
  /** The accounts outside every organization that are shown instead. */
  group?: PeopleGroup;
}) {
  const { can, go, switchTo } = usePortal();
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<{ group?: PeopleGroup; ids: Set<string> }>({
    ids: new Set(),
  });
  const query = useSettled(term.trim().toLowerCase());
  const findsStaff = can("people.record.read");
  const accounts = useQuery({
    queryKey: queryKeys.gridmaster.allUsers(),
    queryFn: fetchGridmasterUsers,
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
  });
  const deleted = useQuery({
    queryKey: queryKeys.gridmaster.deletedAccounts(),
    queryFn: fetchDeletedAccounts,
    staleTime: 30_000,
  });
  const staff = useQuery({
    queryKey: queryKeys.gridmaster.staffSearch(query),
    queryFn: () => searchGridmasterStaff(query).then((result) => result.staff),
    enabled: findsStaff && query.length >= MIN_FIND_LENGTH,
    staleTime: 30_000,
    refetchInterval: false,
  });
  const failure = accounts.error ?? deleted.error ?? staff.error;
  const withoutAccount = term.trim().length >= MIN_FIND_LENGTH ? (staff.data ?? []) : [];
  const everyone: PersonRow[] = [
    ...(accounts.data?.users ?? [])
      .filter((user) => user.platformRole !== "gridmaster")
      .flatMap(accountRows),
    ...(deleted.data?.accounts ?? []).map(deletedRow),
    ...withoutAccount.map((person) => ({
      key: person.employeeId,
      name: person.name || "No name yet",
      email: null,
      organization: { id: person.orgId, name: person.orgName },
      role: null,
      group: null,
      leftAt: null,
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
  ];

  const mayDelete = Boolean(group) && group !== "deleted" && can("people.delete");
  // A choice made in one group doesn't follow into another.
  const chosen = picked.group === group ? picked.ids : new Set<string>();
  const columns =
    group === "deleted"
      ? [NAME, ...DELETED]
      : group
        ? [NAME, ...pastColumns(group), ...(group === "terminated" ? [] : [DUE]), ...REST]
        : [NAME, ...(orgId ? [] : [organizationColumn(choose)]), ROLE, ...REST];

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
        columns={columns}
        rows={everyone}
        only={{
          key: group ?? orgId ?? "all",
          match: (row) =>
            group ? row.group === group : !row.group && (!orgId || row.organization?.id === orgId),
        }}
        around={(table, found) => (
          <ByOrganization
            orgId={orgId}
            onChange={choose}
            counts={accounts.data ? countPeople(found.filter((row) => !row.group)) : null}
            others={{
              title: "Other accounts",
              items: PEOPLE_GROUPS.filter((value) =>
                everyone.some((row) => row.group === value),
              ).map((value) => ({
                value,
                label: GROUP_LABELS[value],
                count: countPeople(found.filter((row) => row.group === value)).total,
              })),
              value: group,
              onChange: (next) => switchTo({ page: "people", view, group: next as PeopleGroup }),
            }}
            noun={["person", "people"]}
          >
            {mayDelete ? (
              <DeleteAccounts
                key={group}
                chosen={[...chosen]}
                terminated={group === "terminated"}
                automatic={accounts.data?.deletesUnused ?? false}
                onDone={() => setPicked({ ids: new Set() })}
              />
            ) : null}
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
            orgId: row.group ? undefined : row.organization?.id,
          })
        }
        loading={accounts.isLoading}
        searching={staff.isLoading}
        startSort={{ id: "name", direction: "asc" }}
        views={VIEWS}
        view={view}
        onView={(next) => switchTo({ page: "people", view: next, orgId, group })}
        searchLabel={orgId ? "Name or email" : "Name, email or organization"}
        searchOf={(row) =>
          // The server already matched these by name, which may be spelled another way.
          row.employeeId
            ? [query, row.name]
            : [
                row.name,
                row.email,
                row.organization?.name,
                ...(row.deleted?.organizations ?? []).map(({ orgName }) => orgName),
              ]
        }
        term={term}
        onTerm={setTerm}
        filters={filters}
        countOf={personOf}
        choice={
          mayDelete
            ? {
                chosen,
                onChange: (ids) => setPicked({ group, ids }),
                keyOf: personOf,
                label: (row) => `Select ${row.name}`,
                can: (row) => Boolean(row.unused),
              }
            : undefined
        }
        empty="No people"
      />
    </div>
  );
}
