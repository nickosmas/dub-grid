"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatOrganizationRoleLabel, formatClientErrorMessage } from "@/lib/client-facing";
import { fetchGridmasterUsers, searchGridmasterStaff } from "@/features/gridmaster/client";
import { PersonAvatar } from "@/components/ui/person-avatar";
import {
  SEARCH_CLEAR_PADDING,
  SearchClearButton,
  clearSearchOnEscape,
} from "@/components/ui/search-clear";
import { Banner } from "@/components/ui/Banner";
import { queryKeys } from "@/lib/query-keys";
import type { PlatformUser } from "@/types";
import { usePortal } from "./navigation";
import { ORGANIZATION_STATE_LABELS } from "./labels";
import { PortalCard, PortalEmptyRow, PortalLoadingRows, PortalRow } from "./PortalCard";
import { usePortalOrganizations } from "./usePortalData";

/** The staff search refuses anything shorter. */
export const MIN_FIND_LENGTH = 2;
const SHOWN = 20;

export function FindBox({
  value,
  onChange,
  label,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative w-full">
      <input
        className="dg-input w-full"
        type="text"
        role="searchbox"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={clearSearchOnEscape(() => onChange(""))}
        style={{ paddingRight: SEARCH_CLEAR_PADDING }}
      />
      {value ? <SearchClearButton onClear={() => onChange("")} /> : null}
    </div>
  );
}

export function useSettled(value: string, delay = 250): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function accountName(user: Pick<PlatformUser, "firstName" | "lastName" | "email">): string {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "No name yet";
}

function accountState(user: PlatformUser): string | null {
  if (user.terminatedAt) return "Terminated";
  if (user.deactivatedAt) return "Deactivated";
  return user.lastSignInAt ? null : "Never signed in";
}

function accountSubtitle(user: PlatformUser): string {
  const memberships = user.memberships ?? [];
  if (memberships.length === 0) return user.email ?? "No organization";
  return memberships
    .map(({ orgRole, orgName }) => `${formatOrganizationRoleLabel(orgRole)} at ${orgName}`)
    .join(", ");
}

function matches(term: string, ...fields: (string | null | undefined)[]): boolean {
  return fields.some((field) => field?.toLowerCase().includes(term));
}

/** Accounts, and staff who never got one, by name or email. An empty term lists every account. */
export function PeopleResults({ term, title }: { term: string; title?: string }) {
  const { can, go } = usePortal();
  const query = useSettled(term.trim().toLowerCase());
  const [showAll, setShowAll] = useState(false);
  const accounts = useQuery({
    queryKey: queryKeys.gridmaster.allUsers(),
    queryFn: fetchGridmasterUsers,
    enabled: can("people.lookup"),
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
  });
  const staff = useQuery({
    queryKey: queryKeys.gridmaster.staffSearch(query),
    queryFn: () => searchGridmasterStaff(query).then((result) => result.staff),
    enabled: can("people.record.read") && query.length >= MIN_FIND_LENGTH,
    staleTime: 30_000,
    refetchInterval: false,
  });
  const failure = accounts.error ?? staff.error;
  const users = (accounts.data?.users ?? []).filter(
    (user) =>
      user.platformRole !== "gridmaster" &&
      (!query ||
        matches(
          query,
          accountName(user),
          user.email,
          ...(user.memberships ?? []).map((membership) => membership.orgName),
        )),
  );
  const withoutAccount = query.length >= MIN_FIND_LENGTH ? (staff.data ?? []) : [];
  const loading = accounts.isLoading || staff.isLoading;
  const shown = showAll ? users : users.slice(0, SHOWN);

  return (
    <div className="flex flex-col gap-3">
      {failure ? (
        <Banner tone="danger">
          {formatClientErrorMessage(failure, "Couldn't search people. Try again.")}
        </Banner>
      ) : null}
      <PortalCard title={title}>
        {loading ? (
          <PortalLoadingRows />
        ) : users.length + withoutAccount.length === 0 ? (
          <PortalEmptyRow>No matches. Try a shorter name or an email.</PortalEmptyRow>
        ) : (
          <>
            {shown.map((user) => (
              <PortalRow
                key={user.id}
                avatar={
                  <PersonAvatar
                    person={{ id: user.id, userId: user.id }}
                    name={accountName(user)}
                    size={36}
                  />
                }
                title={accountName(user)}
                subtitle={accountSubtitle(user)}
                meta={accountState(user)}
                onOpen={() => go({ page: "person", target: { kind: "user", userId: user.id } })}
              />
            ))}
            {withoutAccount.map((person) => (
              <PortalRow
                key={person.employeeId}
                avatar={
                  <PersonAvatar person={{ id: person.employeeId }} name={person.name} size={36} />
                }
                title={person.name || "No name yet"}
                subtitle={person.orgName}
                meta="No account"
                onOpen={() =>
                  go({
                    page: "person",
                    target: { kind: "staff", employeeId: person.employeeId },
                    orgId: person.orgId,
                  })
                }
              />
            ))}
            {users.length > shown.length ? (
              <PortalRow
                title={`Show all ${users.length} accounts`}
                onOpen={() => setShowAll(true)}
              />
            ) : null}
          </>
        )}
      </PortalCard>
    </div>
  );
}

/** Organizations and people at once, as the find box and the top search show them. */
export function FindResults({ term }: { term: string }) {
  const { can, go } = usePortal();
  const organizations = usePortalOrganizations();
  const query = term.trim().toLowerCase();
  const found = (organizations.data ?? []).filter((org) => matches(query, org.name, org.slug));
  return (
    <div className="flex flex-col gap-[18px]">
      {found.length > 0 ? (
        <PortalCard title="Organizations">
          {found.map((org) => (
            <PortalRow
              key={org.id}
              title={org.name}
              meta={ORGANIZATION_STATE_LABELS[org.state]}
              onOpen={() => go({ page: "organization", orgId: org.id })}
            />
          ))}
        </PortalCard>
      ) : null}
      {can("people.lookup") ? <PeopleResults term={term} title="People" /> : null}
    </div>
  );
}
