"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { displayStatusFor } from "@/components/gridmaster/gridmaster-billing-rules";
import { Banner } from "@/components/ui/Banner";
import { StatusPill, type StatusPillTone } from "@/components/ui/status-pill";
import { fetchDeletedOrganizations, fetchGridmasterOrgHealth } from "@/features/gridmaster/client";
import type { DeletedOrganizationSummary } from "@/features/gridmaster/deleted-organizations";
import type { PlatformOrganizationSummary } from "@/features/gridmaster/organization-summary";
import { SETUP_STEP_LABELS, SETUP_STEPS } from "@/features/gridmaster/setup-progress";
import { formatBillingStatusLabel, formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { GridmasterOrgHealthSummary } from "@/types";
import { formatDay } from "../person/person-format";
import { ORGANIZATION_STATE_LABELS, daysAgo, sentence, timeOf } from "./labels";
import { usePortal, type OrganizationsView } from "./navigation";
import { useBillingSummary } from "./PortalBilling";
import { PortalHeading } from "./PortalCard";
import { CellText, PortalTable, type TableColumn } from "./PortalTable";
import type { TableFilter, TableView } from "./table-rows";
import { usePortalOrganizations } from "./usePortalData";

export interface OrganizationRow extends Omit<PlatformOrganizationSummary, "state"> {
  /** Null once it was deleted for good. */
  state: PlatformOrganizationSummary["state"] | null;
  past?: DeletedOrganizationSummary;
  health?: GridmasterOrgHealthSummary;
  /** Its billing in words, for the roles that work on billing. */
  billing?: string;
}

type OrganizationStateName = PlatformOrganizationSummary["state"];

const STATE_TONES: Record<OrganizationStateName, StatusPillTone> = {
  active: "success",
  locked: "warning",
  suspended: "danger",
  archived: "neutral",
};

export function OrganizationState({ state }: { state: OrganizationStateName }) {
  return <StatusPill tone={STATE_TONES[state]}>{ORGANIZATION_STATE_LABELS[state]}</StatusPill>;
}

/** Every organization's counts, setup and risks, as the server lets this role read them. */
export function useOrganizationsHealth(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.gridmaster.orgHealth(null),
    queryFn: () => fetchGridmasterOrgHealth().then((result) => result.organizations),
    enabled,
    staleTime: 30_000,
  });
}

const VIEWS: TableView<OrganizationRow, OrganizationsView>[] = [
  { value: "all", label: "All", match: (row) => !row.past },
  { value: "active", label: "Active", match: (row) => row.state === "active" },
  {
    value: "at-risk",
    label: "At risk",
    match: (row) => row.state !== "archived" && (row.health?.riskFlags.length ?? 0) > 0,
  },
  {
    value: "setup",
    label: "Setup not finished",
    match: (row) => row.state !== "archived" && Boolean(row.health?.setup.progress),
  },
  { value: "suspended", label: "Suspended", match: (row) => row.state === "suspended" },
  { value: "archived", label: "Archived", match: (row) => row.state === "archived" },
  { value: "past", label: "Past", match: (row) => Boolean(row.past) },
];
const NEEDS_HEALTH = new Set<OrganizationsView>(["at-risk", "setup"]);

const NAME: TableColumn<OrganizationRow> = {
  id: "name",
  label: "Organization",
  cell: (row) => <CellText title={row.name} detail={row.slug} />,
  sortBy: (row) => row.name,
};
const STATE: TableColumn<OrganizationRow> = {
  id: "state",
  label: "Status",
  cell: (row) => (row.state ? <OrganizationState state={row.state} /> : null),
  sortBy: (row) => (row.state ? ORGANIZATION_STATE_LABELS[row.state] : null),
};
const BILLING: TableColumn<OrganizationRow> = {
  id: "billing",
  label: "Billing",
  cell: (row) => row.billing ?? "",
  sortBy: (row) => row.billing ?? null,
  from: "md",
};
const HEALTH: TableColumn<OrganizationRow>[] = [
  {
    id: "staff",
    label: "Staff",
    cell: (row) => row.health?.supportSnapshot.employeeCount.toLocaleString("en-US") ?? "",
    sortBy: (row) => row.health?.supportSnapshot.employeeCount ?? null,
    startsDescending: true,
    align: "right",
    from: "sm",
  },
  {
    id: "signin",
    label: "Last sign-in",
    cell: (row) => (row.health ? daysAgo(row.health.supportSnapshot.lastLoginAt) : ""),
    sortBy: (row) => timeOf(row.health?.supportSnapshot.lastLoginAt),
    startsDescending: true,
    from: "lg",
  },
  {
    id: "publish",
    label: "Last publish",
    cell: (row) => (row.health ? daysAgo(row.health.supportSnapshot.lastSchedulePublishAt) : ""),
    sortBy: (row) => timeOf(row.health?.supportSnapshot.lastSchedulePublishAt),
    startsDescending: true,
    from: "lg",
  },
  {
    id: "health",
    label: "Health",
    cell: (row) => row.health?.oversightScore ?? "",
    sortBy: (row) => row.health?.oversightScore ?? null,
    align: "right",
    from: "md",
  },
];

const SETUP: TableColumn<OrganizationRow>[] = [
  {
    id: "step",
    label: "Status",
    cell: ({ health }) =>
      health?.setup.progress ? SETUP_STEP_LABELS[health.setup.progress.step] : "",
    sortBy: ({ health }) =>
      health?.setup.progress ? SETUP_STEPS.indexOf(health.setup.progress.step) : null,
  },
  {
    id: "since",
    label: "Last progress",
    cell: ({ health }) => (health?.setup.progress ? daysAgo(health.setup.progress.since) : ""),
    sortBy: ({ health }) => timeOf(health?.setup.progress?.since),
    align: "right",
  },
];

const day = (value: string | null | undefined) => (
  <span className="whitespace-nowrap">{value ? formatDay(value) : "Unknown"}</span>
);
const PAST: TableColumn<OrganizationRow>[] = [
  {
    id: "joined",
    label: "Joined",
    cell: ({ past }) => day(past?.joinedAt),
    sortBy: ({ past }) => timeOf(past?.joinedAt),
    startsDescending: true,
    from: "sm",
  },
  {
    id: "left",
    label: "Left",
    cell: ({ past }) => day(past?.leftAt),
    sortBy: ({ past }) => timeOf(past?.leftAt),
    startsDescending: true,
  },
  {
    id: "deleted",
    label: "Data deleted",
    cell: ({ past }) => day(past?.deletedAt),
    sortBy: ({ past }) => timeOf(past?.deletedAt),
    startsDescending: true,
    from: "md",
  },
];

function optionsOf(values: (string | undefined)[]) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))]
    .sort()
    .map((value) => ({ value, label: value }));
}

/** Every organization, and the way to set up a new one. */
export default function PortalOrganizations({ view = "all" }: { view?: OrganizationsView }) {
  const { can, go, switchTo } = usePortal();
  const readsHealth = can("organizations.read");
  const readsBilling = can("billing.read");
  const organizations = usePortalOrganizations();
  const health = useOrganizationsHealth(readsHealth);
  const billing = useBillingSummary(readsBilling);
  const past = useQuery({
    queryKey: queryKeys.gridmaster.deletedOrganizations(),
    queryFn: () => fetchDeletedOrganizations().then((result) => result.organizations),
    staleTime: 30_000,
  });
  const healthById = new Map((health.data ?? []).map((entry) => [entry.orgId, entry]));
  const billingById = new Map(
    (billing.data?.organizations ?? []).map((entry) => [
      entry.orgId,
      formatBillingStatusLabel(displayStatusFor(entry)),
    ]),
  );
  const rows: OrganizationRow[] = [
    ...(organizations.data ?? []).map((org) => ({
      ...org,
      health: healthById.get(org.id),
      billing: billingById.get(org.id),
    })),
    ...(past.data ?? []).map((org) => ({
      id: org.id,
      name: org.name,
      slug: org.slug,
      state: null,
      past: org,
    })),
  ];
  const failure = organizations.error ?? past.error ?? health.error ?? billing.error;
  const states = new Set(rows.map((row) => row.state));
  const risks = [...new Set((health.data ?? []).flatMap((entry) => entry.riskFlags))];
  const filters: TableFilter<OrganizationRow>[] = [
    {
      id: "status",
      label: "Status",
      options: (["active", "locked", "suspended", "archived"] as const)
        .filter((state) => states.has(state))
        .map((state) => ({ value: state, label: ORGANIZATION_STATE_LABELS[state] })),
      read: (row) => (row.state ? [row.state] : []),
    },
    {
      id: "billing",
      label: "Billing",
      options: optionsOf(rows.map((row) => row.billing)),
      read: (row) => (row.billing ? [row.billing] : []),
    },
    {
      id: "risk",
      label: "Risk",
      options: risks.sort().map((risk) => ({ value: risk, label: sentence(risk) })),
      read: (row) => row.health?.riskFlags ?? [],
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PortalHeading
        title="Organizations"
        actions={
          can("organizations.manage") ? (
            <Button
              className="dg-btn dg-btn-primary"
              onClick={() => go({ page: "new-organization" })}
            >
              New organization
            </Button>
          ) : null
        }
      />
      {failure ? (
        <Banner tone="danger">
          {formatClientErrorMessage(failure, "Couldn't load everything. Refresh and try again.")}
        </Banner>
      ) : null}
      <PortalTable<OrganizationRow, OrganizationsView>
        label="Organizations"
        one="organization"
        columns={
          view === "setup" && readsHealth
            ? [NAME, ...SETUP]
            : view === "past"
              ? [NAME, ...PAST]
              : [NAME, STATE, ...(readsBilling ? [BILLING] : []), ...(readsHealth ? HEALTH : [])]
        }
        rows={rows}
        rowKey={(row) => row.id}
        onOpen={(row) => () =>
          go({ page: row.past ? "past-organization" : "organization", orgId: row.id })
        }
        loading={organizations.isLoading || past.isLoading || health.isLoading || billing.isLoading}
        startSort={{ id: "name", direction: "asc" }}
        views={VIEWS.filter((item) => readsHealth || !NEEDS_HEALTH.has(item.value))}
        view={view}
        onView={(next) => switchTo({ page: "organizations", view: next })}
        searchLabel="Name or web address"
        searchOf={(row) => [row.name, row.slug]}
        filters={view === "past" ? [] : filters}
        empty={view === "past" ? "No past organizations" : "No organizations"}
      />
    </div>
  );
}
