"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import { Banner } from "@/components/ui/Banner";
import { Pagination } from "@/components/ui/pagination";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { SearchClearButton, clearSearchOnEscape } from "@/components/ui/search-clear";
import { fetchGridmasterSecurity, fetchGridmasterSessions } from "@/features/gridmaster/client";
import { SESSION_STATUS_HINTS } from "@/features/gridmaster/gridmaster-hints";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { GridmasterUserSession, Organization } from "@/types";
import { formatMoment, formatPlatform } from "./person/person-format";
import { plural } from "./portal/labels";
import { usePortal } from "./portal/navigation";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalLoadingRows,
  PortalRow,
} from "./portal/PortalCard";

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

function SessionRow({ session, team = false }: { session: GridmasterUserSession; team?: boolean }) {
  const { go } = usePortal();
  const [open, setOpen] = useState(false);
  const name = session.userName ?? session.userEmail ?? "Deleted account";
  const device = session.deviceLabel ?? "Unknown device";
  return (
    <div>
      <PortalRow
        avatar={
          <PersonAvatar
            person={{ id: session.userId, userId: session.userId }}
            name={name}
            size={32}
          />
        }
        title={name}
        subtitle={[device, session.org?.orgName].filter(Boolean).join(" · ")}
        meta={formatMoment(session.lastActiveAt)}
        actions={
          <Button
            className="dg-btn dg-btn-ghost dg-btn-sm"
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
          >
            {open ? "Hide details" : "Details"}
          </Button>
        }
      />
      {open ? (
        <div className="border-t border-[var(--dg-color-border-light)] [&>*+*]:border-t [&>*+*]:border-[var(--dg-color-border-light)]">
          <FactRow
            label="Email"
            actions={
              team || !session.userEmail ? null : (
                <Button
                  className="dg-btn dg-btn-secondary dg-btn-sm"
                  onClick={() =>
                    go({ page: "person", target: { kind: "user", userId: session.userId } })
                  }
                >
                  Open person
                </Button>
              )
            }
          >
            {session.userEmail ?? "Unknown"}
          </FactRow>
          {session.org ? (
            <FactRow label="Organization">
              {session.org.orgName}
              {session.org.orgRole ? `, ${formatOrganizationRoleLabel(session.org.orgRole)}` : null}
            </FactRow>
          ) : null}
          <FactRow label="Device">
            {[
              device,
              session.platform ? formatPlatform(session.platform) : null,
              session.appVersion ? `app ${session.appVersion}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </FactRow>
          <FactRow label="IP address">{session.ipAddress ?? "Not recorded"}</FactRow>
          <FactRow label="Signed in">{formatMoment(session.createdAt)}</FactRow>
          <FactRow label="Last used">
            {formatMoment(session.lastActiveAt)}. {SESSION_STATUS_HINTS[session.status]}.
          </FactRow>
          <FactRow label="User ID">{session.userId}</FactRow>
          <FactRow label="Session ID">{session.supabaseSessionId ?? session.id}</FactRow>
        </div>
      ) : null}
    </div>
  );
}

function Totals() {
  const { data, error } = useQuery({
    queryKey: queryKeys.gridmaster.security(),
    queryFn: fetchGridmasterSecurity,
    staleTime: 30_000,
  });
  if (error) {
    return (
      <Banner tone="danger">
        {formatClientErrorMessage(error, "Couldn't load the totals. Refresh and try again.")}
      </Banner>
    );
  }
  return (
    <PortalCard title="Totals">
      {data ? (
        <>
          <FactRow label="Used in 24 hours">
            {plural(data.sessionSummary.active24h, "session")}
          </FactRow>
          <FactRow label="Unused for 30 days">
            {plural(data.sessionSummary.stale30d, "session")}
          </FactRow>
          <FactRow label="Push alerts">
            On for {plural(data.mobileDeviceSummary.active, "phone")}, off for{" "}
            {data.mobileDeviceSummary.disabled}
          </FactRow>
        </>
      ) : (
        <PortalLoadingRows rows={3} />
      )}
    </PortalCard>
  );
}

/** Who is signed in across every organization, and for the Owner, across the team. */
export default function GridmasterSecurityView({
  organizations,
  startStatus = "all",
}: {
  organizations: Pick<Organization, "id" | "name">[];
  startStatus?: string;
}) {
  const [search, setSearch] = useState("");
  const [orgId, setOrgId] = useState("all");
  const [platform, setPlatform] = useState<PlatformFilter>("all");
  const [status, setStatus] = useState(startStatus);
  const [page, setPage] = useState(0);

  const query = useQuery({
    queryKey: queryKeys.gridmaster.sessions(page, PAGE_SIZE, `${orgId}:${platform}`),
    queryFn: () =>
      fetchGridmasterSessions({
        orgId: orgId === "all" ? undefined : orgId,
        platform: platform === "all" ? undefined : platform,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    staleTime: 30_000,
  });
  const loaded = query.data?.sessions ?? [];
  const team = query.data?.gridmasterSessions ?? [];
  const wanted = search.trim().toLowerCase();
  const sessions = loaded.filter(
    (session) => matchesSearch(session, wanted) && (status === "all" || session.status === status),
  );

  return (
    <div className="flex flex-col gap-[18px]">
      <Totals />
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
        {organizations.length > 0 ? (
          <CustomSelect
            ariaLabel="Organization"
            value={orgId}
            options={[
              { value: "all", label: "Any organization" },
              ...organizations.map(({ id, name }) => ({ value: id, label: name })),
            ]}
            onChange={(next) => {
              setOrgId(next);
              setPage(0);
            }}
          />
        ) : null}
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
        <PortalCard title="Last used first">
          {query.isLoading ? (
            <PortalLoadingRows />
          ) : sessions.length === 0 ? (
            <PortalEmptyRow>
              {loaded.length > 0 ? "No session on this page matches." : "There are no sessions."}
            </PortalEmptyRow>
          ) : (
            sessions.map((session) => <SessionRow key={session.id} session={session} />)
          )}
        </PortalCard>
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
        <PortalCard title="DubGrid team">
          {team.map((session) => (
            <SessionRow key={session.id} session={session} team />
          ))}
        </PortalCard>
      ) : null}
    </div>
  );
}
