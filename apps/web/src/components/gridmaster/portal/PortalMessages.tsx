"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { Banner } from "@/components/ui/Banner";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchMessages, sendMessage, stopMessage } from "@/features/gridmaster/client";
import {
  isShowing,
  MESSAGE_AUDIENCES,
  type MessageInput,
  type PlatformMessage,
} from "@/features/gridmaster/messages";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { formatMoment } from "../person/person-format";
import { plural, timeOf } from "./labels";
import { MessageComposer } from "./MessageComposer";
import { usePortal } from "./navigation";
import { PortalHeading } from "./PortalCard";
import { CellText, PlainTable, TableSkeleton, type TableColumn } from "./PortalTable";
import { RecordDialog } from "./RecordDialog";
import { useTeamAction } from "./useTeamAction";

const reach = ({ organizations }: PlatformMessage) =>
  organizations === null
    ? "All organizations"
    : organizations.length === 1
      ? organizations[0]!.name
      : plural(organizations.length, "organization");

function MessageStatus({ message }: { message: PlatformMessage }) {
  if (isShowing(message)) return <StatusPill tone="success">Showing</StatusPill>;
  return <StatusPill tone="neutral">{message.stoppedAt ? "Stopped" : "Ended"}</StatusPill>;
}

const COLUMNS: TableColumn<PlatformMessage>[] = [
  {
    id: "message",
    label: "Message",
    cell: (message) => <CellText title={<span className="line-clamp-2">{message.body}</span>} />,
  },
  { id: "to", label: "Sent to", cell: reach, from: "sm" },
  {
    id: "audience",
    label: "Who sees it",
    cell: ({ audience }) => MESSAGE_AUDIENCES[audience],
    from: "md",
  },
  {
    id: "sent",
    label: "Sent",
    cell: ({ sentAt }) => formatMoment(sentAt),
    sortBy: ({ sentAt }) => timeOf(sentAt),
    from: "lg",
  },
  {
    id: "status",
    label: "Status",
    cell: (message) => <MessageStatus message={message} />,
    align: "right",
  },
];

/** Messages DubGrid shows across the top of the web app, and everything sent before. */
export default function PortalMessages() {
  const queryClient = useQueryClient();
  const { currentUserId } = usePortal();
  const { run, busy, stepUpDialog } = useTeamAction();
  const [composing, setComposing] = useState(false);
  const [open, setOpen] = useState<PlatformMessage | null>(null);
  const [stopping, setStopping] = useState<PlatformMessage | null>(null);
  const query = useQuery({
    queryKey: queryKeys.gridmaster.messages(),
    queryFn: () => fetchMessages().then(({ messages }) => messages),
    staleTime: 30_000,
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.messages() });

  async function send(input: MessageInput) {
    const sent = await run(
      (accessToken) => sendMessage(input, accessToken),
      "Message sent",
      "Couldn't send that message. Try again.",
    );
    if (sent) setComposing(false);
    void refresh();
  }

  async function stop(message: PlatformMessage) {
    await run(
      (accessToken) => stopMessage(message.id, accessToken),
      "Message stopped",
      "Couldn't stop that message. Try again.",
    );
    setStopping(null);
    void refresh();
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title="Messages"
        subtitle="Tell organizations something across the top of the web app. The phone app doesn't show it."
        actions={
          <Button className="dg-btn dg-btn-primary" onClick={() => setComposing(true)}>
            New message
          </Button>
        }
      />
      {query.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(query.error, "Couldn't load the messages.")}
        </Banner>
      ) : query.isLoading ? (
        <TableSkeleton rows={4} />
      ) : query.data?.length ? (
        <PlainTable
          label="Messages"
          rows={query.data}
          rowKey={({ id }) => id}
          onOpen={(message) => () => setOpen(message)}
          columns={COLUMNS}
        />
      ) : (
        <EmptyState title="No messages sent yet" />
      )}
      {composing ? (
        <MessageComposer
          sending={busy}
          hidden={stepUpDialog !== null}
          onSend={send}
          onClose={() => setComposing(false)}
        />
      ) : null}
      {open ? (
        <RecordDialog
          title="Message"
          person={{
            id: open.sentBy.id,
            userId: open.sentBy.id,
            name: open.sentBy.id === currentUserId ? "You" : open.sentBy.name,
          }}
          onClose={() => setOpen(null)}
          facts={[
            ["Message", open.body],
            ["Status", <MessageStatus key="status" message={open} />],
            [
              "Sent to",
              open.organizations === null
                ? "All organizations"
                : open.organizations.map(({ name }) => name).join(", ") || "None left",
            ],
            ["Who sees it", MESSAGE_AUDIENCES[open.audience]],
            ["Sent", formatMoment(open.sentAt)],
            open.stoppedAt
              ? ["Stopped", formatMoment(open.stoppedAt)]
              : [isShowing(open) ? "Ends" : "Ended", formatMoment(open.endsAt)],
          ]}
          footer={
            isShowing(open) ? (
              <div className="flex justify-end">
                <Button
                  className="dg-btn dg-btn-secondary"
                  onClick={() => {
                    setStopping(open);
                    setOpen(null);
                  }}
                >
                  Stop showing it
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : null}
      {stopping && !stepUpDialog ? (
        <ConfirmDialog
          title="Stop showing this message?"
          message="It goes away for everyone within a few minutes. To show it again, send a new one."
          confirmLabel="Stop showing it"
          isLoading={busy}
          onCancel={() => setStopping(null)}
          onConfirm={() => stop(stopping)}
        />
      ) : null}
      {stepUpDialog}
    </div>
  );
}
