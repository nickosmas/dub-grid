"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import {
  fetchOrganizationCounts,
  type OrganizationCountsQuery,
} from "@/features/gridmaster/client";
import type {
  OrganizationCounts,
  OrganizationName,
} from "@/features/gridmaster/organization-summary";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { plural } from "./labels";
import { FindBox } from "./PortalFind";
import { useOrganizationNames } from "./usePortalData";

const EVERY = "all";

/** Each count sits under its list's own key, so whatever refreshes the list refreshes it. */
const COUNTS_UNDER: Record<OrganizationCountsQuery["of"], readonly string[]> = {
  activity: queryKeys.gridmaster.auditAll(),
  sessions: queryKeys.gridmaster.security(),
  impersonation: queryKeys.gridmaster.impersonation(),
  views: queryKeys.gridmaster.impersonation(),
  emails: queryKeys.gridmaster.emails(),
};

/** How many rows a list holds for each organization, or null while its filters can't be counted. */
function useOrganizationCounts(query: OrganizationCountsQuery | null): OrganizationCounts | null {
  const { data } = useQuery({
    queryKey: [...(query ? COUNTS_UNDER[query.of] : []), "by-organization", query],
    queryFn: () => fetchOrganizationCounts(query!),
    enabled: query !== null,
    staleTime: 30_000,
    refetchInterval: 5 * 60_000,
  });
  return data ?? null;
}

/** Rows that belong to no organization, kept apart from the ones that do. */
export interface OtherGroup {
  value: string;
  label: string;
  count?: number;
}

export interface OtherGroups {
  title: string;
  items: OtherGroup[];
  value: string | undefined;
  onChange: (value: string) => void;
}

function OrganizationList({
  organizations,
  orgId,
  onChange,
  counts,
  all,
  others,
}: {
  organizations: OrganizationName[];
  orgId: string | undefined;
  onChange: (orgId: string | undefined) => void;
  counts: OrganizationCounts | null;
  all: boolean;
  others: OtherGroups | undefined;
}) {
  const [term, setTerm] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const wanted = term.trim().toLowerCase();
  const found = organizations.filter(({ name }) => name.toLowerCase().includes(wanted));

  // One opened from a link may be far down the list.
  useLayoutEffect(() => {
    const chosen = list.current?.querySelector<HTMLElement>("[aria-current]");
    if (!list.current || !chosen) return;
    const below = chosen.offsetTop + chosen.offsetHeight - list.current.clientHeight;
    if (below > list.current.scrollTop || chosen.offsetTop < list.current.scrollTop) {
      list.current.scrollTop = Math.max(0, below + 80);
    }
  }, [orgId, others?.value]);

  const row = (
    key: string,
    name: string,
    count: number | undefined,
    chosen: boolean,
    choose: () => void,
  ) => (
    <Button
      key={key}
      aria-current={chosen ? "true" : undefined}
      onClick={() => {
        if (!chosen) choose();
      }}
      className={cn(
        "flex min-h-9 w-full cursor-pointer items-baseline justify-between gap-3 rounded-[var(--dg-radius-md)] px-2.5 py-1.5 text-left text-[14px] text-[var(--dg-color-text-primary)]",
        chosen
          ? "bg-[var(--dg-color-bg-secondary)] font-semibold"
          : "bg-transparent hover:bg-[var(--dg-color-bg-secondary)]",
      )}
    >
      <span className="min-w-0 break-words">{name}</span>
      {count === undefined ? null : (
        <span className="dg-tabular-nums shrink-0 text-[13px] font-normal text-[var(--dg-color-text-muted)]">
          {count.toLocaleString("en-US")}
        </span>
      )}
    </Button>
  );

  return (
    <nav
      aria-label="Organizations"
      className="sticky top-0 flex max-h-[calc(100dvh-var(--dg-app-shell-header-height,0px)-7rem)] flex-col overflow-hidden rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] max-xl:hidden"
    >
      <div className="border-b border-[var(--dg-color-border-light)] p-3">
        <FindBox value={term} onChange={setTerm} label="Find an organization" />
      </div>
      <div ref={list} className="relative flex min-h-0 flex-col gap-0.5 overflow-y-auto p-2">
        {all && !wanted
          ? row(EVERY, "All organizations", counts?.total, !orgId && !others?.value, () =>
              onChange(undefined),
            )
          : null}
        {found.map(({ id, name }) =>
          row(id, name, counts ? (counts.byOrganization[id] ?? 0) : undefined, id === orgId, () =>
            onChange(id),
          ),
        )}
        {found.length === 0 && wanted ? (
          <p className="m-0 px-2.5 py-3 text-[14px] text-[var(--dg-color-text-muted)]">
            No organization matches.
          </p>
        ) : null}
        {others && others.items.length > 0 && !wanted ? (
          <div
            role="group"
            aria-label={others.title}
            className="mt-2 flex flex-col gap-0.5 border-t border-[var(--dg-color-border-light)] pt-2"
          >
            <p className="m-0 px-2.5 py-1.5 text-[13px] text-[var(--dg-color-text-muted)]">
              {others.title}
            </p>
            {others.items.map(({ value, label, count }) =>
              row(value, label, count, value === others.value, () => others.onChange(value)),
            )}
          </div>
        ) : null}
      </div>
    </nav>
  );
}

/**
 * Data kept per organization: every organization in a list that stays put at
 * the left, and the chosen one's data beside it. Where there is no room for
 * both, the list is a menu above the data.
 */
export function ByOrganization({
  orgId,
  onChange,
  counts = null,
  noun,
  all = true,
  others,
  children,
}: {
  orgId: string | undefined;
  onChange: (orgId: string | undefined) => void;
  counts?: OrganizationCounts | null;
  /** What is counted, one and many. Names the chosen organization above its data. */
  noun?: readonly [one: string, many?: string];
  /** Off where only one organization can be shown at a time. */
  all?: boolean;
  others?: OtherGroups;
  children: ReactNode;
}) {
  const { data: organizations = [], isLoading } = useOrganizationNames();
  const listed =
    isLoading || organizations.length > 1 || orgId !== undefined || (others?.items.length ?? 0) > 0;
  const other = others?.items.find(({ value }) => value === others.value);
  const chosen = other
    ? other.label
    : orgId
      ? organizations.find(({ id }) => id === orgId)?.name
      : all
        ? "All organizations"
        : undefined;
  const count = other
    ? other.count
    : counts
      ? orgId
        ? (counts.byOrganization[orgId] ?? 0)
        : counts.total
      : undefined;

  // The data keeps its place in the tree, so it isn't redrawn once the names arrive.
  return (
    <div
      className={cn(listed && "xl:grid xl:grid-cols-[248px_minmax(0,1fr)] xl:items-start xl:gap-5")}
    >
      {listed ? (
        <OrganizationList
          organizations={organizations}
          orgId={orgId}
          onChange={onChange}
          counts={counts}
          all={all}
          others={others}
        />
      ) : null}
      <div className="flex min-w-0 flex-col gap-4">
        {listed ? (
          <div className="flex xl:hidden">
            <CustomSelect
              ariaLabel="Organization"
              value={other?.value ?? orgId ?? EVERY}
              options={[
                ...(all ? [{ value: EVERY, label: "All organizations" }] : []),
                ...organizations.map(({ id, name }) => ({ value: id, label: name })),
                ...(others?.items ?? []).map(({ value, label }) => ({ value, label })),
              ]}
              onChange={(next) => {
                if (others?.items.some(({ value }) => value === next)) others.onChange(next);
                else onChange(next === EVERY ? undefined : next);
              }}
            />
          </div>
        ) : null}
        {listed && noun && chosen ? (
          <h2 className="m-0 flex flex-wrap items-baseline gap-x-2 text-[16px] font-semibold text-[var(--dg-color-text-primary)] max-xl:hidden">
            {chosen}
            {count === undefined ? null : (
              <span className="dg-tabular-nums text-[14px] font-normal text-[var(--dg-color-text-muted)]">
                {plural(count, ...noun)}
              </span>
            )}
          </h2>
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** The same, for a list the server counts under the filters the list has on. */
export function CountedByOrganization({
  query,
  ...rest
}: Omit<Parameters<typeof ByOrganization>[0], "counts"> & {
  query: OrganizationCountsQuery | null;
}) {
  return <ByOrganization {...rest} counts={useOrganizationCounts(query)} />;
}
