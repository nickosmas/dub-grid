"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ChevronRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { OrganizationViewGate } from "@/components/OrganizationViewGate";
import { ProtectedRoute } from "@/components/RouteGuards";
import { Button } from "@/components/Button";
import { PageContainer } from "@/components/PageContainer";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { ShiftChangeCard } from "@/components/shift-change/ShiftChangeCard";
import { useAuth } from "@/components/AuthProvider";
import { usePermissions } from "@/hooks";
import { useNotificationsRealtime } from "@/hooks/useNotificationsRealtime";
import { queryKeys } from "@/lib/query-keys";
import {
  audienceForViewer,
  formatAlertTime,
  formatNotificationMetadata,
  groupAlertsByDay,
  resolveAlertDestination,
  type Audience,
} from "@dubgrid/domain";
import {
  formatCompactScheduleDate,
  shiftChangeAlertDays,
  type ShiftChangeAlertDay,
} from "@dubgrid/schedule-core";
import {
  fetchNotificationById,
  markAllNotificationsRead,
  markNotificationsRead,
  searchNotifications,
  type NotificationCursor,
  type NotificationSearchParams,
} from "@/features/notifications/client";
import type { Notification } from "@/types";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { MaybeHint } from "@/components/ui/hint";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { formatAlertFullTime } from "@/components/alertFullTime";

const PAGE_SIZE = 25;

// Every alert, newest first: the page is a record of what happened (item 63).
const LIST_QUERY: NotificationSearchParams = { limit: PAGE_SIZE, archived: "all", sort: "desc" };

function AlertsInboxPage() {
  const router = useRouter();
  const pathname = usePathname();
  const openNotificationId = useSearchParams().get("open");
  // Clearing the param once the alert is open means re-opening the same alert
  // from the bell is a fresh change of the prop.
  const clearOpenParam = useCallback(
    () => router.replace(pathname, { scroll: false }),
    [router, pathname],
  );
  return (
    <ProtectedRoute>
      <OrganizationViewGate
        heading="Alerts aren't available in a view-only session"
        description="Each person's alerts are private to them."
      >
        <PageContainer maxWidth={820}>
          <InboxView
            openNotificationId={openNotificationId}
            onOpenHandled={clearOpenParam}
            navigate={(href) => router.push(href)}
            prefetch={(href) => router.prefetch(href)}
          />
        </PageContainer>
      </OrganizationViewGate>
    </ProtectedRoute>
  );
}

interface InboxViewProps {
  /** An alert to open on arrival, e.g. from the header bell. */
  openNotificationId?: string | null;
  /** Called once the requested alert is open (or reported missing). */
  onOpenHandled?: () => void;
  /** Goes to an alert's subject; the page and the portal supply the router. */
  navigate?: (href: string) => void;
  /**
   * Warms an alert's subject before the click. Rows are buttons, not links,
   * so nothing about the destination route loads until they call this on
   * hover or focus; without it every click paid for the route's code and
   * data after the fact, which read as lag.
   */
  prefetch?: (href: string) => void;
}

export function InboxView({
  openNotificationId = null,
  onOpenHandled,
  navigate,
  prefetch,
}: InboxViewProps = {}) {
  const { user } = useAuth();
  const perms = usePermissions();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const audience = audienceForViewer(perms);

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [cursor, setCursor] = useState<NotificationCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeTick, setRealtimeTick] = useState(0);
  // What was unread when it reached this page: it keeps its dot for the visit
  // even though the page marks it read so the bell clears.
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const requestSeq = useRef(0);
  const notificationsRef = useRef<Notification[]>([]);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const handleRealtimeChange = useCallback(() => {
    // Past the first page a reload would drop what "Show older" loaded, so a
    // new alert waits for the next visit there.
    if (notificationsRef.current.length <= PAGE_SIZE) setRealtimeTick((tick) => tick + 1);
  }, []);

  useNotificationsRealtime({ userId, onChange: handleRealtimeChange });

  const refreshBell = useCallback(() => {
    if (userId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.all(userId) });
    }
  }, [queryClient, userId]);

  /** Looking at the page counts as seeing everything on it. */
  const markSeen = useCallback(async () => {
    if (document.visibilityState === "hidden") return;
    const unread = notificationsRef.current.filter((n) => !n.readAt);
    if (unread.length === 0) return;
    setFreshIds((prev) => new Set([...prev, ...unread.map((n) => n.id)]));
    const now = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
    // Mark all skips archived alerts, and one archived unread on the phone
    // would otherwise keep its dot here for good.
    const archived = unread.filter((n) => n.archivedAt).map((n) => n.id);
    try {
      await Promise.all([
        markAllNotificationsRead(),
        archived.length > 0 ? markNotificationsRead(archived) : Promise.resolve(),
      ]);
      refreshBell();
    } catch {
      // The dots still show; the bell catches up on the next visit.
    }
  }, [refreshBell]);

  useEffect(() => {
    let cancelled = false;
    const seq = ++requestSeq.current;
    setLoadingPage(true);
    setError(null);
    searchNotifications(LIST_QUERY)
      .then((response) => {
        if (cancelled || seq !== requestSeq.current) return;
        const items = response.notifications ?? [];
        setNotifications(items);
        setCursor(response.nextCursor);
        setHasMore(items.length >= PAGE_SIZE && response.nextCursor !== null);
      })
      .catch((err) => {
        if (cancelled || seq !== requestSeq.current) return;
        setError(formatClientErrorMessage(err, "Refresh and try again."));
      })
      .finally(() => {
        if (!cancelled && seq === requestSeq.current) setLoadingPage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [realtimeTick]);

  useEffect(() => {
    if (!loadingPage) void markSeen();
  }, [loadingPage, notifications, markSeen]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void markSeen();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [markSeen]);

  const handleShowOlder = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await searchNotifications({ ...LIST_QUERY, cursor });
      const incoming = response.notifications ?? [];
      setNotifications((prev) => [...prev, ...incoming]);
      setCursor(response.nextCursor);
      setHasMore(incoming.length >= PAGE_SIZE && response.nextCursor !== null);
    } catch (err) {
      toast.error(formatClientErrorMessage(err, "We couldn't load older alerts. Try again."));
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, loadingMore]);

  const markRead = useCallback(
    async (n: Notification) => {
      if (n.readAt) return;
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === n.id ? { ...item, readAt: new Date().toISOString() } : item,
        ),
      );
      try {
        await markNotificationsRead([n.id]);
        refreshBell();
      } catch {
        setNotifications((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, readAt: null } : item)),
        );
      }
    },
    [refreshBell],
  );

  const toggleExpanded = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  /** Goes to the alert's subject, or unfolds it when it has nowhere to go. */
  const openSubject = useCallback(
    (n: Notification) => {
      void markRead(n);
      const destination = resolveAlertDestination(n);
      if (destination && navigate) {
        navigate(destination.href);
        return;
      }
      toggleExpanded(n.id);
    },
    [markRead, navigate, toggleExpanded],
  );

  const handleRowClick = useCallback(
    (n: Notification) => {
      // A shift change with its days opens to Before and After in place.
      if (shiftChangeAlertDays(n).length > 0) {
        void markRead(n);
        toggleExpanded(n.id);
        return;
      }
      openSubject(n);
    },
    [markRead, openSubject, toggleExpanded],
  );

  const handleRowIntent = useCallback(
    (n: Notification) => {
      if (!prefetch) return;
      const destination = resolveAlertDestination(n);
      if (destination) prefetch(destination.href);
    },
    [prefetch],
  );

  // Open the alert a deep link or the bell asked for. The first page may not
  // hold it, so fall back to a lookup by id. The collaborators live in a ref
  // so a re-render mid-lookup (a realtime reload, the portal passing a fresh
  // callback) cannot cancel or repeat it.
  const openCollaboratorsRef = useRef({ notifications, openSubject, onOpenHandled });
  useEffect(() => {
    openCollaboratorsRef.current = { notifications, openSubject, onOpenHandled };
  });
  const handledOpenIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!openNotificationId) {
      handledOpenIdRef.current = null;
      return;
    }
    if (loadingPage || handledOpenIdRef.current === openNotificationId) return;
    handledOpenIdRef.current = openNotificationId;
    const {
      notifications: loaded,
      openSubject: open,
      onOpenHandled: done,
    } = openCollaboratorsRef.current;
    const found = loaded.find((n) => n.id === openNotificationId);
    (found ? Promise.resolve(found) : fetchNotificationById(openNotificationId))
      .then((n) => {
        if (n) open(n);
        else toast.error("That alert is no longer available");
      })
      .catch(() => toast.error("That alert is no longer available"))
      .finally(() => done?.());
  }, [openNotificationId, loadingPage]);

  const groups = useMemo(() => groupAlertsByDay(notifications, new Date()), [notifications]);
  const now = new Date();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <header>
        <h1
          style={{
            margin: 0,
            fontSize: "var(--dg-type-page-title-size)",
            fontWeight: 700,
            color: "var(--dg-color-text-primary)",
          }}
        >
          Alerts
        </h1>
      </header>

      <main style={{ minWidth: 0 }}>
        {loadingPage ? (
          <ListPlaceholder />
        ) : error ? (
          <EmptyState heading="Couldn't load alerts" description={error} />
        ) : notifications.length === 0 ? (
          <EmptyState heading="No alerts" description="You're all caught up." />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {groups.map((group) => (
              <section
                key={group.key}
                aria-labelledby={`alerts-group-${group.key}`}
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                <h2
                  id={`alerts-group-${group.key}`}
                  className="dg-type-content-group-heading"
                  style={{ margin: 0 }}
                >
                  {group.label}
                </h2>
                <ul
                  role="list"
                  style={{
                    listStyle: "none",
                    margin: 0,
                    padding: 0,
                    background: "var(--dg-color-surface)",
                    border: "1px solid var(--dg-color-border)",
                    borderRadius: "var(--dg-radius-lg)",
                    overflow: "hidden",
                  }}
                >
                  {group.items.map((n, index) => (
                    <AlertRow
                      key={n.id}
                      notification={n}
                      isFirst={index === 0}
                      fresh={freshIds.has(n.id) || !n.readAt}
                      time={formatAlertTime(n.createdAt, now)}
                      audience={audience}
                      expanded={expandedIds.has(n.id)}
                      onClick={() => handleRowClick(n)}
                      onIntent={() => handleRowIntent(n)}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {hasMore && (
              <div style={{ display: "flex", justifyContent: "center" }}>
                <Button
                  type="button"
                  className="dg-btn dg-btn-ghost"
                  onClick={handleShowOlder}
                  disabled={loadingMore}
                >
                  <ButtonLoading loading={loadingMore}>Show older</ButtonLoading>
                </Button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

const CLAMP_THREE_LINES = {
  display: "-webkit-box",
  WebkitLineClamp: 3,
  WebkitBoxOrient: "vertical",
  overflow: "hidden",
} as const;

interface AlertRowProps {
  notification: Notification;
  isFirst: boolean;
  /** Unread when it reached the page: shows the new dot for this visit. */
  fresh: boolean;
  time: string;
  audience: Audience;
  expanded: boolean;
  onClick: () => void;
  /** Hover or keyboard focus on the row: a click is likely next. */
  onIntent?: () => void;
}

function AlertRow({
  notification,
  isFirst,
  fresh,
  time,
  audience,
  expanded,
  onClick,
  onIntent,
}: AlertRowProps) {
  const destination = resolveAlertDestination(notification);
  const days = shiftChangeAlertDays(notification);
  const details = formatNotificationMetadata(notification.metadata, { audience });
  // An organization's own notes read inline; platform rows unfold on demand.
  const inlineDetails = audience === "org" ? details : [];
  const disclosure = audience === "platform" && !destination ? details : [];
  const unfolds = days.length > 0 || disclosure.length > 0;
  const action = unfolds
    ? expanded
      ? "Hide details"
      : "Show details"
    : (destination?.label ?? "Open");

  return (
    <li style={{ borderTop: isFirst ? "none" : "1px solid var(--dg-color-border-light)" }}>
      <Button
        type="button"
        onClick={onClick}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        aria-label={`${notification.title}: ${notification.message}${fresh ? " (new)" : ""}. ${action}`}
        aria-expanded={unfolds ? expanded : undefined}
        style={{
          width: "100%",
          display: "grid",
          gridTemplateColumns: "8px minmax(0, 1fr) auto 16px",
          alignItems: "center",
          gap: 12,
          padding: "12px 16px",
          textAlign: "left",
          background: "none",
          border: "none",
          borderRadius: 0,
          cursor: "pointer",
          fontFamily: "inherit",
          color: "inherit",
          whiteSpace: "normal",
        }}
      >
        <MaybeHint content={fresh ? "New since your last look" : null}>
          <span
            aria-hidden
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: fresh ? "var(--dg-color-brand)" : "transparent",
            }}
          />
        </MaybeHint>
        <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <span
            style={{
              fontSize: "var(--dg-fs-body-sm)",
              fontWeight: 600,
              lineHeight: 1.35,
              color: "var(--dg-color-text-primary)",
            }}
          >
            {notification.title}
          </span>
          {/* A shift change with its days says it in Before and After, so its
              line would only repeat them. Any other line stops at three. */}
          {days.length === 0 && (
            <TruncationHint content={notification.message}>
              <span
                style={{
                  fontSize: "var(--dg-fs-label)",
                  color: "var(--dg-color-text-secondary)",
                  lineHeight: 1.5,
                  whiteSpace: "pre-line",
                  ...CLAMP_THREE_LINES,
                }}
              >
                {notification.message}
              </span>
            </TruncationHint>
          )}
          {inlineDetails.map((entry) => (
            <span
              key={entry.label}
              style={{
                fontSize: "var(--dg-fs-label)",
                color: "var(--dg-color-text-secondary)",
                lineHeight: 1.5,
              }}
            >
              <span style={{ color: "var(--dg-color-text-muted)" }}>{entry.label}: </span>
              {entry.value}
            </span>
          ))}
        </span>
        <MaybeHint content={formatAlertFullTime(notification.createdAt)}>
          <span
            className="dg-tabular-nums"
            style={{
              fontSize: "var(--dg-fs-footnote)",
              color: "var(--dg-color-text-subtle)",
              whiteSpace: "nowrap",
            }}
          >
            {time}
          </span>
        </MaybeHint>
        <ChevronRight
          size={16}
          aria-hidden
          style={{
            color: "var(--dg-color-text-faint)",
            transform: unfolds && expanded ? "rotate(90deg)" : undefined,
            transition: "transform var(--dg-duration-fast) ease",
          }}
        />
      </Button>
      {expanded && days.length > 0 && (
        <ShiftChangeDays days={days} href={destination?.href ?? "/schedule"} />
      )}
      {expanded && disclosure.length > 0 && <PlatformDetails entries={disclosure} />}
    </li>
  );
}

function ShiftChangeDays({ days, href }: { days: ShiftChangeAlertDay[]; href: string }) {
  const several = days.length > 1;
  return (
    <div
      style={{
        padding: "0 16px 16px 36px",
        display: "flex",
        flexDirection: "column",
        gap: 12,
      }}
    >
      {days.map((day) => (
        <div key={day.date} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {several && (
            <span className="dg-type-content-group-heading">
              {formatCompactScheduleDate(day.date)}
            </span>
          )}
          <ShiftChangeCard change={day.change} />
        </div>
      ))}
      <Link
        href={href}
        style={{
          alignSelf: "flex-start",
          fontSize: "var(--dg-fs-label)",
          fontWeight: 600,
          color: "var(--dg-color-link)",
          textDecoration: "none",
        }}
      >
        {several
          ? "Open the schedule"
          : `Open ${formatCompactScheduleDate(days[0]!.date)} on the schedule`}
      </Link>
    </div>
  );
}

function PlatformDetails({ entries }: { entries: { label: string; value: string }[] }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, auto) minmax(0, 1fr)",
        gap: "4px 12px",
        margin: "0 16px 16px 36px",
        padding: 10,
        border: "1px solid var(--dg-color-border-light)",
        borderRadius: "var(--dg-radius-md)",
        background: "var(--dg-color-bg-secondary)",
        fontSize: "var(--dg-fs-label)",
      }}
    >
      <span className="dg-type-content-group-heading" style={{ gridColumn: "1 / -1" }}>
        Details
      </span>
      {entries.map((entry) => (
        <Fragment key={entry.label}>
          <span style={{ color: "var(--dg-color-text-muted)" }}>{entry.label}</span>
          <span style={{ color: "var(--dg-color-text-primary)", wordBreak: "break-word" }}>
            {entry.value}
          </span>
        </Fragment>
      ))}
    </div>
  );
}

function ListPlaceholder() {
  return (
    <div
      className="overflow-hidden rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)]"
      aria-busy="true"
      aria-label="Loading alerts"
    >
      {["w-[40%]", "w-[32%]", "w-[46%]", "w-[36%]"].map((width, index) => (
        <div
          key={index}
          className="flex gap-3 border-b border-[var(--dg-color-border-light)] p-4 last:border-b-0"
        >
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={`h-3 ${width}`} />
            <Skeleton className="h-2.5 w-[70%]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default AlertsInboxPage;
