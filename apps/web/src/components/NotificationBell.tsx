"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { useIsOrganizationView } from "@/components/OrganizationViewGate";
import { EmptyState } from "@/components/EmptyState";
import { ScrollOverflowCue } from "@/components/ui/ScrollOverflowCue";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { Hint, MaybeHint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { formatAlertFullTime } from "@/components/alertFullTime";
import {
  fetchNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/features/notifications/client";
import { formatAlertTime, resolveAlertDestination } from "@dubgrid/domain";
import { useAuth } from "@/components/AuthProvider";
import { usePermissions } from "@/hooks";
import { useNotificationsRealtime } from "@/hooks/useNotificationsRealtime";
import { useAccountRealtimeInvalidation } from "@/hooks/useAccountRealtimeInvalidation";
import { queryKeys } from "@/lib/query-keys";
import type { Notification } from "@/types";

/**
 * @param onViewAll Optional override for the "View all" footer. When provided,
 *   it replaces the default `/alerts` link, e.g. so the gridmaster portal
 *   can route to its own in-portal feed view instead of ejecting to the app.
 * @param onOpenItem Optional override for a row click. Without it a row links
 *   to the alert's subject (the schedule, a person, the request board) and
 *   marks it read on the way; the gridmaster portal passes it to open the
 *   alert in its own inbox view.
 * @param hidden Show an empty slot of the bell's size while the reader is
 *   already on the alerts page. The bell stays mounted rather than being
 *   dropped from the header because it is the only host of the
 *   account-freshness realtime channel (profile, session and preference
 *   changes), and unmounting it there would silently drop those invalidations
 *   on that one route.
 * @param opens Which way the list opens. `above` is for a bell at the foot of
 *   a side menu on the left of the window.
 */
export default function NotificationBell({
  onViewAll,
  onOpenItem,
  hidden = false,
  opens = "below",
}: {
  onViewAll?: () => void;
  onOpenItem?: (id: string) => void;
  hidden?: boolean;
  opens?: "below" | "above";
} = {}) {
  const { user } = useAuth();
  const isView = useIsOrganizationView();
  const userId = user?.id ?? null;
  // Alerts are org-filtered server-side, so the org is part of this cache's
  // identity, not just of the request.
  const { orgId } = usePermissions();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  // What was unread when this opening's list arrived: it keeps its dot while
  // the menu stays open, though opening marks it seen so the count clears.
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  const markedThisOpening = useRef(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: unreadCount = 0 } = useQuery({
    queryKey: userId
      ? queryKeys.notifications.unreadCount(userId, orgId)
      : ["notifications", "anon", "unreadCount"],
    queryFn: fetchUnreadNotificationCount,
    enabled: !!userId && !isView,
    // No refetchInterval. useNotificationsRealtime (mounted just below)
    // invalidates the ["notifications", userId] prefix on every CDC event for
    // this user, which covers this key, and re-invalidates after a channel
    // error resolves — so a 60s poll on every route was re-asking a question
    // realtime had already answered.
    //
    // Focus refetch stays as the backstop realtime cannot give: a socket that
    // died quietly across a laptop sleep never raises CHANNEL_ERROR.
    refetchOnWindowFocus: true,
  });

  const {
    data: notifications = [],
    isFetching: refreshing,
    isLoading: loading,
    isError: failed,
    refetch,
  } = useQuery<Notification[]>({
    queryKey: userId
      ? queryKeys.notifications.recent(userId, orgId)
      : ["notifications", "anon", "recent"],
    queryFn: () => fetchNotifications({ limit: 20 }),
    enabled: open && !!userId && !isView,
  });

  useNotificationsRealtime({ userId });
  useAccountRealtimeInvalidation({ userId, queryClient });

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  // Close on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        const btn = ref.current?.querySelector("button");
        btn?.focus();
      }
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleToggle() {
    setOpen((prev) => !prev);
  }

  const invalidateAll = useCallback(() => {
    if (!userId) return;
    void queryClient.invalidateQueries({
      queryKey: queryKeys.notifications.all(userId),
    });
  }, [queryClient, userId]);

  // The reader is leaving for the alert's subject; the read mark must not
  // hold the navigation, so it runs behind it and the badge follows.
  async function handleMarkRead(id: string) {
    try {
      await markNotificationRead(id);
      invalidateAll();
    } catch {
      // The alerts page and realtime will settle it; nothing to show here.
    }
  }

  // Opening the bell is looking at it (item 63): once the list is in, what
  // was new keeps its dot for this opening and everything is marked seen.
  useEffect(() => {
    if (!open) {
      markedThisOpening.current = false;
      return;
    }
    // Waits for this opening's own fetch, so the dots are the current ones.
    if (refreshing || failed || markedThisOpening.current) return;
    markedThisOpening.current = true;
    const unread = notifications.filter((n) => !n.readAt).map((n) => n.id);
    setFreshIds(new Set(unread));
    if (unread.length === 0 && unreadCount === 0) return;
    markAllNotificationsRead()
      .then(invalidateAll)
      .catch(() => {
        // The count stays until the next opening; nothing to show here.
      });
  }, [open, refreshing, failed, notifications, unreadCount, invalidateAll]);

  const bellLabel = unreadCount > 0 ? `Alerts (${unreadCount} new)` : "Alerts";

  // Holds the bell's width so the rest of the header stays put on that page.
  if (hidden) return <div aria-hidden style={{ width: 36, height: 36, flexShrink: 0 }} />;

  return (
    <div ref={ref} style={{ position: "relative", display: "flex", alignItems: "center" }}>
      {/* The badge stops at 9+, so the hint gives the real count. */}
      <Hint content={hint(bellLabel)} side={opens === "above" ? "right" : "bottom"}>
        <Button
          onClick={handleToggle}
          aria-label={bellLabel}
          data-tour="alerts-bell"
          aria-expanded={open}
          aria-haspopup="true"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 36,
            height: 36,
            background: open ? "var(--dg-color-bg-secondary)" : "transparent",
            border: "1px solid " + (open ? "var(--dg-color-border)" : "transparent"),
            borderRadius: "var(--dg-btn-radius)",
            cursor: "pointer",
            position: "relative",
            color: "var(--dg-color-text-muted)",
            transition:
              "background var(--dg-duration-fast) ease, border-color var(--dg-duration-fast) ease",
          }}
          onMouseEnter={(e) => {
            if (!open) {
              e.currentTarget.style.background = "var(--dg-color-bg-secondary)";
              e.currentTarget.style.borderColor = "var(--dg-color-border)";
            }
          }}
          onMouseLeave={(e) => {
            if (!open) {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.borderColor = "transparent";
            }
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          <NumericBadge
            label={`${unreadCount} new alerts`}
            size="sm"
            tone="danger"
            count={unreadCount}
            max={9}
            style={{ position: "absolute", top: -1, right: 1, zIndex: 1 }}
          />
        </Button>
      </Hint>

      {open && (
        <div
          role="region"
          aria-label="Alerts"
          style={{
            position: "absolute",
            ...(opens === "above"
              ? { bottom: "calc(100% + 6px)", left: 0 }
              : { top: "calc(100% + 6px)", right: 0 }),
            width: 360,
            maxHeight: 440,
            background: "var(--dg-color-surface)",
            border: "1px solid var(--dg-color-border)",
            borderRadius: "var(--dg-radius-lg)",
            boxShadow: "var(--shadow-menu)",
            zIndex: 200,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 16px",
              borderBottom: "1px solid var(--dg-color-border-light)",
            }}
          >
            <span
              style={{
                fontSize: "var(--dg-fs-label)",
                fontWeight: 700,
                color: "var(--dg-color-text-primary)",
              }}
            >
              Alerts
            </span>
          </div>

          {/* List */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {loading ? (
              <div
                style={{
                  padding: 24,
                  textAlign: "center",
                  color: "var(--dg-color-text-muted)",
                  fontSize: "var(--dg-fs-label)",
                }}
              >
                Loading
              </div>
            ) : isView ? (
              <EmptyState
                size="inline"
                title="Alerts aren't available in a view-only session"
                description="Each person's alerts are private to them."
                style={{ margin: 12 }}
              />
            ) : failed && notifications.length === 0 ? (
              <EmptyState
                size="inline"
                title="Couldn't load your alerts"
                description="Check your connection, then try again."
                action={
                  <Button
                    type="button"
                    className="dg-btn dg-btn-secondary"
                    onClick={() => void refetch()}
                  >
                    Try again
                  </Button>
                }
                style={{ margin: 12 }}
              />
            ) : notifications.length === 0 ? (
              <EmptyState size="inline" title="No alerts" style={{ margin: 12 }} />
            ) : (
              notifications.map((n) => (
                <BellRow
                  key={n.id}
                  notification={n}
                  fresh={freshIds.has(n.id) || !n.readAt}
                  onOpenItem={onOpenItem}
                  onNavigate={() => {
                    setOpen(false);
                    if (!n.readAt) void handleMarkRead(n.id);
                  }}
                />
              ))
            )}
          </div>

          {/* Footer: view all */}
          {isView ? null : onViewAll ? (
            <Button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAll();
              }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                padding: "10px 16px",
                border: "none",
                borderTop: "1px solid var(--dg-color-border-light)",
                background: "var(--dg-color-surface)",
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                color: "var(--dg-color-link)",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
            >
              View all alerts
            </Button>
          ) : (
            <Link
              href="/alerts"
              onClick={() => setOpen(false)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 16px",
                borderTop: "1px solid var(--dg-color-border-light)",
                background: "var(--dg-color-surface)",
                fontSize: "var(--dg-fs-caption)",
                fontWeight: 600,
                color: "var(--dg-color-link)",
                textDecoration: "none",
                fontFamily: "inherit",
              }}
            >
              View all alerts
            </Link>
          )}
          <ScrollOverflowCue />
        </div>
      )}
    </div>
  );
}

const ROW_STYLE = {
  display: "flex",
  alignItems: "flex-start",
  gap: 12,
  background: "transparent",
  width: "100%",
  boxSizing: "border-box",
  padding: "12px 16px",
  border: "none",
  borderBottom: "1px solid var(--dg-color-border-light)",
  cursor: "pointer",
  fontFamily: "inherit",
  textAlign: "left",
  textDecoration: "none",
  color: "inherit",
  transition: "background var(--dg-duration-fast) ease",
} as const;

function BellRow({
  notification: n,
  fresh,
  onOpenItem,
  onNavigate,
}: {
  notification: Notification;
  /** New when this opening's list arrived: shows the dot. */
  fresh: boolean;
  onOpenItem?: (id: string) => void;
  onNavigate: () => void;
}) {
  const destination = resolveAlertDestination(n);
  // The popup renders on every page, so the rows do not prefetch on mount;
  // hovering or focusing one is the signal that a click is likely, and by
  // then the subject route is warm.
  const router = useRouter();
  const warm = () => {
    if (destination) router.prefetch(destination.href);
  };
  const label = `${n.title}: ${n.message}${fresh ? " (new)" : ""}${
    destination ? `. ${destination.label}` : ""
  }`;
  const content = (
    <>
      <MaybeHint content={fresh ? "New since your last look" : null}>
        <span
          aria-hidden
          style={{
            flexShrink: 0,
            width: 8,
            height: 8,
            marginTop: 6,
            borderRadius: "50%",
            background: fresh ? "var(--dg-color-brand)" : "transparent",
          }}
        />
      </MaybeHint>
      {/* The global button rule is nowrap; a row is prose, so it wraps here
          and breaks a bare URL or email rather than widening the popover. */}
      <div style={{ flex: 1, minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere" }}>
        <div
          style={{
            fontSize: "var(--dg-fs-label)",
            fontWeight: 600,
            lineHeight: 1.35,
            color: "var(--dg-color-text-primary)",
          }}
        >
          {n.title}
        </div>
        <TruncationHint content={n.message}>
          <div
            style={{
              fontSize: "var(--dg-fs-caption)",
              color: "var(--dg-color-text-secondary)",
              marginTop: 2,
              lineHeight: 1.45,
              // An alert is a line: a long one stops at three.
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {n.message}
          </div>
        </TruncationHint>
      </div>
      {/* The bell has no day headings, so a bare clock gets its date here. */}
      <MaybeHint content={formatAlertFullTime(n.createdAt)}>
        <span
          className="dg-tabular-nums"
          style={{
            flexShrink: 0,
            fontSize: "var(--dg-fs-footnote)",
            color: "var(--dg-color-text-subtle)",
            whiteSpace: "nowrap",
          }}
        >
          {formatAlertTime(n.createdAt, new Date())}
        </span>
      </MaybeHint>
    </>
  );

  if (onOpenItem) {
    return (
      <Button
        spinner={false}
        aria-label={label}
        style={ROW_STYLE}
        onClick={() => {
          onNavigate();
          onOpenItem(n.id);
        }}
      >
        {content}
      </Button>
    );
  }
  return (
    <Link
      href={destination?.href ?? "/alerts"}
      prefetch={false}
      aria-label={label}
      style={ROW_STYLE}
      onClick={onNavigate}
      onPointerEnter={warm}
      onFocus={warm}
    >
      {content}
    </Link>
  );
}
