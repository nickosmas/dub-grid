"use client";

import { useQuery } from "@tanstack/react-query";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { formatMoney } from "@/features/billing/overview";
import { fetchDeletedOrganization } from "@/features/gridmaster/client";
import type {
  DeletedOrganization,
  DeletedOrganizationBilling,
} from "@/features/gridmaster/deleted-organizations";
import { formatBillingStatusLabel, formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { formatDay, formatMoment } from "../person/person-format";
import { plural } from "./labels";
import { usePortal } from "./navigation";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalHeading,
  PortalLoadingRows,
  PortalRow,
} from "./PortalCard";

const VISIT_LABELS = {
  view: "Viewed the organization",
  account: "Used a member's account",
} as const;

const newestFirst = <T,>(items: T[]): T[] => [...items].reverse();

function Billing({ billing }: { billing: DeletedOrganizationBilling }) {
  return (
    <PortalCard title="Billing">
      <FactRow label="Last status">
        {billing.status ? formatBillingStatusLabel(billing.status) : "None"}
      </FactRow>
      <FactRow label="Trial">
        {billing.trialStartedAt
          ? `Started ${formatDay(billing.trialStartedAt)}${billing.trialEndsAt ? `, ended ${formatDay(billing.trialEndsAt)}` : ""}`
          : "Never started"}
      </FactRow>
      {billing.subscriptions.map((subscription) => (
        <FactRow key={subscription.startedAt} label="Subscription">
          {`${plural(subscription.seats, "seat")}, started ${formatDay(subscription.startedAt)}`}
          {subscription.canceledAt ? `, canceled ${formatDay(subscription.canceledAt)}` : ""}
        </FactRow>
      ))}
      <FactRow label="Stripe customer">{billing.stripeCustomerId ?? "None"}</FactRow>
    </PortalCard>
  );
}

function Record({ organization }: { organization: DeletedOrganization }) {
  const { billing, invoices, seatHistory, notes, visits } = organization;
  return (
    <>
      <PortalCard title="Organization">
        <FactRow label="Web address">{organization.slug ?? "None"}</FactRow>
        <FactRow label="Joined">
          {organization.joinedAt ? formatDay(organization.joinedAt) : "Unknown"}
        </FactRow>
        <FactRow label="Left">{formatDay(organization.leftAt)}</FactRow>
        <FactRow label="Data deleted">{formatDay(organization.deletedAt)}</FactRow>
        <FactRow label="Staff records">{organization.staffCount.toLocaleString("en-US")}</FactRow>
      </PortalCard>
      <PortalCard title="Super Admins">
        {organization.superAdmins.length === 0 ? (
          <PortalEmptyRow>No Super Admins</PortalEmptyRow>
        ) : (
          organization.superAdmins.map((person) => (
            <PortalRow
              key={person.userId}
              avatar={
                <PersonAvatar
                  person={{ id: person.userId, userId: person.userId }}
                  name={person.name ?? ""}
                  size={28}
                />
              }
              title={person.name ?? "Name not recorded"}
              meta={`From ${formatDay(person.joinedAt)}${person.leftAt ? ` to ${formatDay(person.leftAt)}` : ""}`}
            />
          ))
        )}
      </PortalCard>
      {billing ? <Billing billing={billing} /> : null}
      {invoices ? (
        <PortalCard title="Payments">
          {invoices.length === 0 ? (
            <PortalEmptyRow>No payments</PortalEmptyRow>
          ) : (
            newestFirst(invoices).map((invoice) => (
              <PortalRow
                key={`${invoice.stripeInvoiceId}-${invoice.kind}`}
                title={formatMoney(invoice.amountCents, invoice.currency)}
                subtitle={invoice.kind === "failed" ? "Failed" : "Paid"}
                tone={invoice.kind === "failed" ? "danger" : "neutral"}
                meta={formatDay(invoice.occurredAt)}
              />
            ))
          )}
        </PortalCard>
      ) : null}
      {seatHistory ? (
        <PortalCard title="Seats">
          {seatHistory.length === 0 ? (
            <PortalEmptyRow>No seat changes</PortalEmptyRow>
          ) : (
            newestFirst(seatHistory).map((entry, index) => (
              <PortalRow
                key={index}
                title={plural(entry.seats, "seat")}
                meta={formatDay(entry.recordedAt)}
              />
            ))
          )}
        </PortalCard>
      ) : null}
      {notes ? (
        <PortalCard title="Private notes">
          {notes.length === 0 ? (
            <PortalEmptyRow>No notes</PortalEmptyRow>
          ) : (
            newestFirst(notes).map((note) => (
              <PortalRow
                key={note.id}
                title={<span className="font-normal whitespace-pre-wrap">{note.body}</span>}
                meta={formatDay(note.createdAt)}
              />
            ))
          )}
        </PortalCard>
      ) : null}
      {visits ? (
        <PortalCard title="DubGrid team visits">
          {visits.length === 0 ? (
            <PortalEmptyRow>No visits</PortalEmptyRow>
          ) : (
            newestFirst(visits).map((visit) => (
              <PortalRow
                key={`${visit.kind}-${visit.startedAt}`}
                title={VISIT_LABELS[visit.kind]}
                meta={formatMoment(visit.startedAt)}
              />
            ))
          )}
        </PortalCard>
      ) : null}
    </>
  );
}

/** What DubGrid keeps of an organization after its data was deleted. Read only. */
export default function PastOrganization({ orgId }: { orgId: string }) {
  const { back } = usePortal();
  const { data, error, isLoading } = useQuery({
    queryKey: queryKeys.gridmaster.deletedOrganization(orgId),
    queryFn: () => fetchDeletedOrganization(orgId),
    retry: false,
  });
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title={data?.organization.name ?? "Past organization"}
        subtitle="Its schedules, staff data and activity log were deleted. These records are kept."
        onBack={back}
      />
      {error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(
            error,
            "Couldn't load this organization. Refresh and try again.",
          )}
        </Banner>
      ) : null}
      {isLoading ? (
        <PortalCard>
          <PortalLoadingRows />
        </PortalCard>
      ) : null}
      {data ? <Record organization={data.organization} /> : null}
    </div>
  );
}
