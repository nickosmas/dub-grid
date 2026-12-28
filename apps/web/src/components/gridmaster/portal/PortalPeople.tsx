"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchGridmasterUsers, searchGridmasterStaff } from "@/features/gridmaster/client";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { PlatformUser } from "@/types";
import { daysAgo, timeOf } from "./labels";
import { usePortal, type PeopleView } from "./navigation";
import { OrganizationPicker } from "./OrganizationPicker";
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

const COLUMNS: TableColumn<PersonRow>[] = [
  {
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
  },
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
  const rows = orgId ? everyone.filter((row) => row.organization?.id === orgId) : everyone;
  const options = (values: (string | null)[]) =>
    [...new Set(values.filter((value): value is string => value !== null))]
      .sort()
      .map((value) => ({ value, label: value }));
  const filters: TableFilter<PersonRow>[] = [
    {
      id: "role",
      label: "Role",
      options: options(rows.map((row) => row.role)),
      read: (row) => (row.role ? [row.role] : []),
    },
    {
      id: "account",
      label: "Account",
      options: ACCOUNT_STATES.filter((state) => rows.some((row) => row.account === state)).map(
        (state) => ({ value: state, label: state }),
      ),
      read: (row) => [row.account],
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PortalHeading
        title="People"
        subtitle={findsStaff ? "Search to find staff who don't have an account." : undefined}
        actions={
          <OrganizationPicker
            orgId={orgId}
            onChange={(next) => switchTo({ page: "people", view, orgId: next })}
          />
        }
      />
      {failure ? (
        <Banner tone="danger">
          {formatClientErrorMessage(failure, "Couldn't load people. Refresh and try again.")}
        </Banner>
      ) : null}
      <PortalTable<PersonRow, PeopleView>
        key={orgId ?? "all"}
        label="People"
        one="person"
        many="people"
        columns={COLUMNS}
        rows={rows}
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
        groupOf={
          orgId
            ? undefined
            : ({ organization }) =>
                organization && { key: organization.id, label: organization.name }
        }
        withoutGroup="No organization"
        countOf={(row) => row.userId ?? row.key}
        empty="No people"
      />
    </div>
  );
}
