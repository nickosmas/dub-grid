"use client";

import { PersonAvatar } from "@/components/ui/person-avatar";
import {
  DATA_REQUEST_KINDS,
  describeDue,
  type DataRequest,
} from "@/features/gridmaster/data-requests";
import type { LegalHold } from "@/features/gridmaster/legal-holds";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  exportGridmasterAuditLog,
  fetchDataRequests,
  fetchGridmasterCompliance,
  fetchLegalHolds,
} from "@/features/gridmaster/client";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import type { OrganizationCounts } from "@/features/gridmaster/organization-summary";
import { queryKeys } from "@/lib/query-keys";
import { describeAuditEvent } from "@/lib/activity-log-utils";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { formatDay, formatMoment } from "./person/person-format";
import { plural, todayIso } from "./portal/labels";
import { usePortal } from "./portal/navigation";
import { ByOrganization } from "./portal/ByOrganization";
import { FactRow, PortalCard, PortalHeading } from "./portal/PortalCard";
import { KeyFigures, PortalSection } from "./portal/PortalFigures";
import { CellText, PortalTable, type TableColumn } from "./portal/PortalTable";
import { useOrganizationNamer } from "./portal/usePortalData";
import { Banner } from "@/components/ui/Banner";
import type { GridmasterComplianceSummary } from "@/types";

type ComplianceEvent = GridmasterComplianceSummary["gdprEvents"][number];

const OPEN_REQUESTS: TableColumn<DataRequest>[] = [
  {
    id: "person",
    label: "Person",
    cell: (request) => (
      <div className="flex min-w-0 items-center gap-2.5">
        <PersonAvatar
          person={{ id: request.userId, userId: request.userId }}
          name={request.name ?? request.email ?? "Unnamed person"}
          size={28}
        />
        <CellText title={request.name ?? request.email ?? "Unnamed person"} />
      </div>
    ),
    sortBy: (request) => request.name ?? request.email,
  },
  {
    id: "wants",
    label: "Asked for",
    cell: (request) => DATA_REQUEST_KINDS[request.kind],
    sortBy: (request) => request.kind,
  },
  {
    id: "due",
    label: "Due",
    cell: (request) => describeDue(request.dueOn, todayIso()),
    sortBy: (request) => request.dueOn,
  },
];

const OPEN_HOLDS: TableColumn<LegalHold>[] = [
  {
    id: "about",
    label: "Person or organization",
    cell: (hold) => <CellText title={hold.name ?? "No longer on record"} />,
    sortBy: (hold) => hold.name,
  },
  { id: "reason", label: "Reason", cell: (hold) => <CellText title={hold.reason} />, from: "sm" },
  {
    id: "started",
    label: "Started",
    cell: (hold) => formatDay(hold.startedAt),
    sortBy: (hold) => hold.startedAt,
    startsDescending: true,
  },
];

const eventColumns = (nameOf: (orgId: string | null) => string): TableColumn<ComplianceEvent>[] => [
  {
    id: "event",
    label: "Event",
    cell: (event) => <CellText title={describeAuditEvent(event.action, event.details)} />,
    sortBy: (event) => describeAuditEvent(event.action, event.details),
  },
  {
    id: "organization",
    label: "Organization",
    cell: (event) => nameOf(event.orgId),
    sortBy: (event) => (event.orgId ? nameOf(event.orgId) : null),
    from: "md",
  },
  {
    id: "by",
    label: "By",
    cell: (event) => event.actorEmail ?? "Not recorded",
    sortBy: (event) => event.actorEmail,
    from: "sm",
  },
  {
    id: "time",
    label: "Time",
    cell: (event) => formatMoment(event.createdAt),
    sortBy: (event) => event.createdAt,
    startsDescending: true,
  },
];

export default function GridmasterComplianceView({
  orgId,
  onChooseOrg,
}: {
  /** One organization's records, or everyone's. */
  orgId?: string;
  onChooseOrg: (orgId: string | undefined) => void;
}) {
  const { go, can } = usePortal();
  const handlesRequests = can("people.data.manage");
  const nameOf = useOrganizationNamer();
  const stepUp = useStepUpAction();
  const [exporting, setExporting] = useState(false);
  const [exportConfirm, setExportConfirm] = useState(false);
  const complianceQuery = useQuery({
    queryKey: queryKeys.gridmaster.compliance(),
    queryFn: fetchGridmasterCompliance,
    staleTime: 30_000,
  });
  const compliance = complianceQuery.data;
  const requestsQuery = useQuery({
    queryKey: queryKeys.gridmaster.dataRequests(null),
    queryFn: () => fetchDataRequests().then(({ requests }) => requests),
    enabled: handlesRequests,
    staleTime: 30_000,
  });
  const holdsQuery = useQuery({
    queryKey: queryKeys.gridmaster.legalHolds(null),
    queryFn: () => fetchLegalHolds().then(({ holds }) => holds),
    enabled: handlesRequests,
    staleTime: 30_000,
  });

  async function handleExportHighRisk() {
    setExporting(true);
    try {
      await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const result = await exportGridmasterAuditLog(
          { highRiskOnly: true, limit: 1000 },
          accessToken,
        );
        const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `dubgrid-high-risk-audit-${result.exportedAt.slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success(`Exported ${result.rowCount} audit entries`);
      });
    } catch (err: unknown) {
      toast.error(formatClientErrorMessage(err, "Couldn't export audit entries."));
    } finally {
      setExporting(false);
      setExportConfirm(false);
    }
  }

  const read = (count: number | undefined) =>
    count === undefined
      ? complianceQuery.error
        ? null
        : undefined
      : count.toLocaleString("en-US");
  const everyEvent = [
    ...(compliance?.gdprEvents ?? []),
    ...(compliance?.accountDeletionEvents ?? []),
  ];
  const events = orgId ? everyEvent.filter((event) => event.orgId === orgId) : everyEvent;
  const counts: OrganizationCounts = { total: everyEvent.length, byOrganization: {} };
  for (const { orgId: id } of everyEvent) {
    if (id) counts.byOrganization[id] = (counts.byOrganization[id] ?? 0) + 1;
  }
  const eventsShown = eventColumns(nameOf).filter(({ id }) => !orgId || id !== "organization");

  return (
    <div className="flex flex-col gap-6">
      <PortalHeading
        title="Compliance"
        actions={
          <Button
            className="dg-btn dg-btn-secondary"
            onClick={() => setExportConfirm(true)}
            disabled={exporting}
          >
            <ButtonLoading loading={exporting}>Export high-risk activity</ButtonLoading>
          </Button>
        }
      />
      {complianceQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(
            complianceQuery.error,
            "Couldn't load compliance. Refresh and try again.",
          )}
        </Banner>
      ) : null}
      <ByOrganization
        orgId={orgId}
        onChange={onChooseOrg}
        counts={compliance ? counts : null}
        noun={["event"]}
      >
        {orgId ? null : (
          <KeyFigures
            items={[
              { label: "Terms accepted", value: read(compliance?.termsAcceptanceCount) },
              { label: "Cookie choices recorded", value: read(compliance?.cookieConsentCount) },
              {
                label: "Profile changes waiting",
                value: read(compliance?.pendingProfileChangeRequestCount),
              },
            ]}
          />
        )}
        {handlesRequests && !orgId ? (
          <PortalSection title="Open data requests">
            <PortalTable
              label="Open data requests"
              one="request"
              columns={OPEN_REQUESTS}
              rows={requestsQuery.data ?? []}
              rowKey={(request) => request.id}
              onOpen={(request) => () =>
                go({ page: "person", target: { kind: "user", userId: request.userId } })
              }
              loading={requestsQuery.isLoading}
              startSort={{ id: "due", direction: "asc" }}
              empty={requestsQuery.error ? "Couldn't load data requests" : "No open requests"}
            />
          </PortalSection>
        ) : null}
        {handlesRequests && !orgId ? (
          <PortalSection title="Legal holds">
            <PortalTable
              label="Legal holds"
              one="hold"
              columns={OPEN_HOLDS}
              rows={holdsQuery.data ?? []}
              rowKey={(hold) => hold.id}
              onOpen={(hold) => () =>
                go(
                  hold.userId
                    ? { page: "person", target: { kind: "user", userId: hold.userId } }
                    : { page: "organization", orgId: hold.orgId! },
                )
              }
              loading={holdsQuery.isLoading}
              startSort={{ id: "started", direction: "desc" }}
              empty={holdsQuery.error ? "Couldn't load legal holds" : "No legal holds"}
            />
          </PortalSection>
        ) : null}
        <PortalSection title="Data and deleted accounts" detail="Last 30 days">
          <PortalTable
            label="Data and deleted accounts"
            one="event"
            columns={eventsShown}
            rows={events}
            rowKey={(event) => `${event.action}-${event.id}`}
            loading={!compliance && !complianceQuery.error}
            startSort={{ id: "time", direction: "desc" }}
            empty="None in the last 30 days"
          />
        </PortalSection>
      </ByOrganization>
      {stepUp.dialog}
      {exportConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Export up to 1,000 high-risk activity records?"
          confirmLabel="Export"
          variant="warning"
          isLoading={exporting}
          onConfirm={handleExportHighRisk}
          onCancel={() => setExportConfirm(false)}
        />
      )}
    </div>
  );
}
