"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState } from "@/components/EmptyState";
import { InvitationActions } from "@/components/gridmaster/person/PersonInvitationActions";
import { formatMoment } from "@/components/gridmaster/person/person-format";
import { Banner } from "@/components/ui/Banner";
import { Pagination } from "@/components/ui/pagination";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchGridmasterEmails, type GridmasterEmailsQuery } from "@/features/gridmaster/client";
import { EMAIL_STATUS, type GridmasterEmail } from "@/features/gridmaster/emails";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { CellText, PlainTable, TableSkeleton, type TableColumn } from "./PortalTable";
import { RecordDialog } from "./RecordDialog";

function EmailResultPill({ email }: { email: GridmasterEmail }) {
  const { label, tone } = EMAIL_STATUS[email.status];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}

const SUBJECT: TableColumn<GridmasterEmail> = {
  id: "subject",
  label: "Subject",
  cell: (email) => email.subject,
  from: "md",
};
const REST: TableColumn<GridmasterEmail>[] = [
  {
    id: "sent",
    label: "Sent",
    cell: (email) => <span className="whitespace-nowrap">{formatMoment(email.sentAt)}</span>,
    from: "sm",
  },
  { id: "result", label: "Result", cell: (email) => <EmailResultPill email={email} /> },
];

function EmailDialog({
  email,
  onChanged,
  onClose,
}: {
  email: GridmasterEmail;
  onChanged: () => void;
  onClose: () => void;
}) {
  const { label, meaning } = EMAIL_STATUS[email.status];
  return (
    <RecordDialog
      title={email.subject}
      facts={[
        ["To", email.recipient],
        ...(email.orgName ? [["Organization", email.orgName] as [string, string]] : []),
        ["Sent", formatMoment(email.sentAt)],
        ["Result", `${label}, ${formatMoment(email.statusAt)}. ${meaning}`],
        ...(email.problem ? [["Reason given", email.problem] as [string, string]] : []),
      ]}
      footer={
        email.invitation ? (
          <div className="flex items-center gap-2">
            <InvitationActions invitation={email.invitation} onChanged={onChanged} />
          </div>
        ) : undefined
      }
      onClose={onClose}
    />
  );
}

/** Sent emails, newest first. A row opens what became of it, with Resend for an open invitation. */
export function EmailTable({
  query: filters,
  only,
}: {
  query: Omit<GridmasterEmailsQuery, "page">;
  /** What the page already says, so no row repeats it. */
  only?: "organization" | "person";
}) {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<GridmasterEmail | null>(null);
  const [page, setPage] = useState(0);
  const key = JSON.stringify(filters);
  const [shownKey, setShownKey] = useState(key);
  if (shownKey !== key) {
    setShownKey(key);
    setPage(0);
  }
  const query = useQuery({
    queryKey: queryKeys.gridmaster.emailList(page, key),
    queryFn: () => fetchGridmasterEmails({ ...filters, page }),
    staleTime: 30_000,
  });
  const { emails = [], hasNext = false, connected = true } = query.data ?? {};
  const to: TableColumn<GridmasterEmail> = {
    id: "to",
    label: "To",
    cell: (email) => (
      <CellText title={email.recipient} detail={only === "organization" ? null : email.orgName} />
    ),
  };
  const about: TableColumn<GridmasterEmail> = {
    id: "about",
    label: "Subject",
    cell: (email) => <CellText title={email.subject} detail={email.orgName} />,
  };

  if (query.error) {
    return (
      <Banner tone="danger">
        {formatClientErrorMessage(query.error, "Couldn't load the emails. Refresh and try again.")}
      </Banner>
    );
  }
  if (query.isLoading) return <TableSkeleton />;
  return (
    <>
      {connected ? null : (
        <Banner tone="info">
          Delivery results aren&apos;t connected. Every email stays at Sent until Resend reports to
          DubGrid.
        </Banner>
      )}
      {emails.length === 0 ? (
        <EmptyState
          size="compact"
          title={filters.result || filters.search ? "No email matches" : "No emails yet"}
        />
      ) : (
        <PlainTable
          label="Emails"
          columns={only === "person" ? [about, ...REST] : [to, SUBJECT, ...REST]}
          rows={emails}
          rowKey={(email) => String(email.id)}
          onOpen={(email) => () => setOpened(email)}
        />
      )}
      {page > 0 || hasNext ? (
        <Pagination
          page={page + 1}
          hasNext={hasNext}
          onPageChange={(next) => setPage(next - 1)}
          summary={`Page ${page + 1}`}
        />
      ) : null}
      {opened ? (
        <EmailDialog
          email={opened}
          onClose={() => setOpened(null)}
          onChanged={() => {
            setOpened(null);
            void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.emails() });
          }}
        />
      ) : null}
    </>
  );
}
