"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import { EmptyState } from "@/components/EmptyState";
import { Banner } from "@/components/ui/Banner";
import { Pagination } from "@/components/ui/pagination";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SearchClearButton, clearSearchOnEscape } from "@/components/ui/search-clear";
import {
  fetchGridmasterSecurity,
  fetchGridmasterSessions,
  type OrganizationCountsQuery,
} from "@/features/gridmaster/client";
import { SESSION_STATUS_HINTS } from "@/features/gridmaster/gridmaster-hints";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { GridmasterUserSession } from "@/types";
import { formatMoment, formatPlatform } from "./person/person-format";
import { usePortal } from "./portal/navigation";
import { KeyFigures, PortalSection } from "./portal/PortalFigures";
import { CellText, PlainTable, TableSkeleton, type TableColumn } from "./portal/PortalTable";
import { RecordDialog } from "./portal/RecordDialog";

const PAGE_SIZE = 50;

type PlatformFilter = "all" | "web" | "ios" | "android" | "unknown";

const PLATFORM_OPTIONS: { value: PlatformFilter; label: string }[] = [
  { value: "all", label: "Any device" },
  { value: "web", label: "Web" },
  { value: "ios", label: "iPhone" },
  { value: "android", label: "Android" },
  { value: "unknown", label: "Unknown" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "Any time" },
  { value: "active", label: SESSION_STATUS_HINTS.active },
  { value: "recent", label: SESSION_STATUS_HINTS.recent },
  { value: "stale", label: SESSION_STATUS_HINTS.stale },
];

function matchesSearch(session: GridmasterUserSession, search: string): boolean {
  if (!search) return true;
  return [
    session.userName,
    session.userEmail,
    session.userId,
    session.deviceLabel,
    session.ipAddress,
    session.org?.orgName,
    session.org?.orgSlug,
    session.org?.orgRole ? formatOrganizationRoleLabel(session.org.orgRole) : null,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(search);
}

const deviceOf = (session: GridmasterUserSession) => session.deviceLabel ?? "Unknown device";
const nameOf = (session: GridmasterUserSession) =>
  session.userName ?? session.userEmail ?? "Deleted account";

const PERSON: TableColumn<GridmasterUserSession> = {
  id: "person",
  label: "Person",
  cell: (session) => (
    <span className="flex items-center gap-2.5">
      <PersonAvatar
        person={{ id: session.userId, userId: session.userId }}
        name={nameOf(session)}
        size={28}
      />
      <CellText title={nameOf(session)} detail={session.userName ? session.userEmail : null} />
    </span>
  ),
};
const ORGANIZATION: TableColumn<GridmasterUserSession> = {
  id: "organization",
  label: "Organization",
  cell: (session) => session.org?.orgName ?? "None",
  from: "lg",
};
const REST: TableColumn<GridmasterUserSession>[] = [
  { id: "device", label: "Device", cell: deviceOf, from: "sm" },
  {
    id: "address",
    label: "IP address",
    cell: (session) => session.ipAddress ?? "Not recorded",
    from: "xl",
  },
  { id: "used", label: "Last used", cell: (session) => formatMoment(session.lastActiveAt) },
];

function SessionDialog({
  session,
  team,
  onClose,
}: {
  session: GridmasterUserSession;
  team: boolean;
  onClose: () => void;
}) {
  const { go } = usePortal();
  const { org } = session;
  return (
    <RecordDialog
      title={nameOf(session)}
      person={{ id: session.userId, userId: session.userId, name: nameOf(session) }}
      facts={[
        ["Email", session.userEmail ?? "Unknown"],
        ...(org
          ? [
              [
                "Organization",
                [org.orgName, org.orgRole ? formatOrganizationRoleLabel(org.orgRole) : null]
                  .filter(Boolean)
                  .join(", "),
              ] as [string, string],
            ]
          : []),
        [
          "Device",
          [
            deviceOf(session),
            session.platform ? formatPlatform(session.platform) : null,
            session.appVersion ? `app ${session.appVersion}` : null,
          ]
            .filter(Boolean)
            .join(" · "),
        ],
        ["IP address", session.ipAddress ?? "Not recorded"],
        ["Signed in", formatMoment(session.createdAt)],
        [
          "Last used",
          `${formatMoment(session.lastActiveAt)}. ${SESSION_STATUS_HINTS[session.status]}.`,
        ],
        ["User ID", session.userId],
        ["Session ID", session.supabaseSessionId ?? session.id],
      ]}
      footer={
        team || !session.userEmail ? undefined : (
          <Button
            className="dg-btn dg-btn-secondary"
            onClick={() =>
              go({
                page: "person",
                target: { kind: "user", userId: session.userId },
                orgId: org?.orgId,
              })
            }
          >
            Open person
          </Button>
        )
      }
      onClose={onClose}
    />
  );
}

function Totals() {
  const { data, error } = useQuery({
    queryKey: queryKeys.gridmaster.security(),
    queryFn: fetchGridmasterSecurity,
    staleTime: 30_000,
  });
  const sessions = data?.sessionSummary;
  const phones = data?.mobileDeviceSummary;
  const read = (count: number | undefined) =>
    count === undefined ? (error ? null : undefined) : count.toLocaleString("en-US");
  return (
    <KeyFigures
      items={[
        { label: "Used in 24 hours", value: read(sessions?.active24h), detail: "Sessions" },
        { label: "Unused for 30 days", value: read(sessions?.stale30d), detail: "Sessions" },
        {
          label: "Phones with notifications on",
          value: read(phones?.active),
          detail: phones ? `Off on ${phones.disabled}` : undefined,
        },
      ]}
    />
  );
}

/** Who is signed in across every organization, and for the Owner, across the team. */
export default function GridmasterSecurityView({
  orgId,
  startStatus = "all",
  around = (list) => list,
}: {
  /** One organization's sessions, or everyone's. */
  orgId?: string;
  startStatus?: string;
  /** Draws around the list, given what counts its rows. */
  around?: (list: ReactNode, counted: OrganizationCountsQuery) => ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [status, setStatus] = useState(startStatus);
  const [page, setPage] = useState(0);
  const [shownOrgId, setShownOrgId] = useState(orgId);
  if (shownOrgId !== orgId) {
    setShownOrgId(orgId);
    setPage(0);
  }
  const [opened, setOpened] = useState<{ session: GridmasterUserSession; team: boolean } | null>(
    null,
  );

  const query = useQuery({
    queryKey: queryKeys.gridmaster.sessions(page, PAGE_SIZE, `${orgId ?? "all"}:${platform}`),
    queryFn: () =>
      fetchGridmasterSessions({
        orgId,
        platform: platform === "all" ? undefined : platform,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    staleTime: 30_000,
  });
  const loaded = query.data?.sessions ?? [];
  // The team belongs to no organization.
  const team = orgId ? [] : (query.data?.gridmasterSessions ?? []);
  const wanted = search.trim().toLowerCase();
  const sessions = loaded.filter(
    (session) => matchesSearch(session, wanted) && (status === "all" || session.status === status),
  );

  return around(
    <div className="flex flex-col gap-[18px]">
      {orgId ? null : <Totals />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <input
            className={`dg-input w-full ${search ? "pr-9" : ""}`}
            aria-label="Search this page of sessions"
            placeholder="Search this page"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={clearSearchOnEscape(() => setSearch(""))}
          />
          {search ? <SearchClearButton onClear={() => setSearch("")} /> : null}
        </div>
        <CustomSelect
          ariaLabel="Device"
          value={platform}
          options={PLATFORM_OPTIONS}
          onChange={(next) => {
            setPlatform(next as PlatformFilter);
            setPage(0);
          }}
        />
        <CustomSelect
          ariaLabel="Last used"
          value={status}
          options={STATUS_OPTIONS}
          onChange={setStatus}
        />
      </div>
      {query.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(
            query.error,
            "Couldn't load the sessions. Refresh and try again.",
          )}
        </Banner>
      ) : (
        <>
          {query.isLoading ? (
            <TableSkeleton />
          ) : sessions.length === 0 ? (
            <EmptyState
              size="compact"
              title={loaded.length > 0 ? "No session on this page matches" : "No sessions"}
            />
          ) : (
            <PlainTable
              label="Sessions"
              columns={orgId ? [PERSON, ...REST] : [PERSON, ORGANIZATION, ...REST]}
              rows={sessions}
              rowKey={(session) => session.id}
              onOpen={(session) => () => setOpened({ session, team: false })}
            />
          )}
        </>
      )}
      {page > 0 || loaded.length >= PAGE_SIZE ? (
        <Pagination
          page={page + 1}
          hasNext={loaded.length >= PAGE_SIZE}
          onPageChange={(next) => setPage(next - 1)}
          summary={`Page ${page + 1}`}
        />
      ) : null}
      {team.length > 0 ? (
        <PortalSection title="DubGrid team">
          <PlainTable
            label="DubGrid team sessions"
            columns={[PERSON, ...REST]}
            rows={team}
            rowKey={(session) => session.id}
            onOpen={(session) => () => setOpened({ session, team: true })}
          />
        </PortalSection>
      ) : null}
      {opened ? <SessionDialog {...opened} onClose={() => setOpened(null)} /> : null}
    </div>,
    { of: "sessions", platform: platform === "all" ? undefined : platform },
  );
}
