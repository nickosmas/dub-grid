"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchFollowUps } from "@/features/gridmaster/client";
import { daysUntilDue, describeDue } from "@/features/gridmaster/data-requests";
import type { FollowUp } from "@/features/gridmaster/notes";
import { queryKeys } from "@/lib/query-keys";
import { todayIso } from "./labels";
import { usePortal, type PortalPlace } from "./navigation";
import { PortalSection } from "./PortalFigures";
import { CellText, PlainTable } from "./PortalTable";

const placeOf = ({ about }: FollowUp): PortalPlace =>
  "orgId" in about
    ? { page: "organization", orgId: about.orgId }
    : { page: "person", target: { kind: "user", userId: about.userId } };

/** What the viewer said they would do, or was given. Nothing to do draws nothing. */
export function FollowUps() {
  const { can, go } = usePortal();
  const query = useQuery({
    queryKey: queryKeys.gridmaster.notes("mine"),
    queryFn: () => fetchFollowUps().then(({ followUps }) => followUps),
    enabled: can("notes.use"),
    staleTime: 30_000,
  });
  const today = todayIso();
  if (!query.data?.length) return null;
  return (
    <PortalSection title="Your follow-ups" detail={String(query.data.length)}>
      <PlainTable
        label="Your follow-ups"
        rows={query.data}
        rowKey={(item) => item.id}
        onOpen={(item) => () => go(placeOf(item))}
        columns={[
          {
            id: "note",
            label: "Note",
            cell: (item) => (
              <CellText
                title={<span className="line-clamp-2">{item.body}</span>}
                detail={
                  item.leftBy
                    ? `${item.aboutName}. ${item.leftBy} can't do it any more.`
                    : item.aboutName
                }
              />
            ),
          },
          {
            id: "due",
            label: "Due",
            align: "right",
            cell: (item) => (
              <span
                className={
                  daysUntilDue(item.dueOn, today) <= 0
                    ? "text-[var(--dg-color-warning-text)]"
                    : undefined
                }
              >
                {describeDue(item.dueOn, today)}
              </span>
            ),
          },
        ]}
      />
    </PortalSection>
  );
}
