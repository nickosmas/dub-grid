import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Stack, useIsFocused } from "expo-router";
import { createDetailStackOptions } from "../../../shared/navigation/top-level-stack";
import { StyleSheet, View } from "react-native";
import { useLargeTitleCollapse } from "../../../shared/navigation/useLargeTitleCollapse";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import type { MobileNotification, MobileNotificationsResponse } from "@dubgrid/contracts";
import { formatAlertTime, groupAlertsByDay } from "@dubgrid/domain";
import { shiftChangeAlertDays, type ShiftChangeAlertDay } from "@dubgrid/schedule-core";
import { Button } from "../../../shared/components/Button";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { Screen } from "../../../shared/components/Screen";
import { getScreenGutter } from "../../../shared/components/screen-layout";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { Text } from "../../../shared/components/Text";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { NotificationRow } from "../components/NotificationRow";
import { ShiftChangeAlertSheet } from "../components/ShiftChangeAlertSheet";
import { useMobileNotificationsRealtimeTick } from "../hooks/useMobileNotificationsRealtimeTick";
import { filterNotificationsForViewer } from "../lib/notification-visibility";
import {
  bulkUpdateNotifications,
  getNotifications,
  markAllNotificationsRead,
  type MobileNotificationsListParams,
} from "../../../shared/lib/api";
import { queryClient } from "../../../shared/lib/query-client";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { setBootstrapUnreadCount } from "../lib/unread-cache";
import {
  WEB_ONLY_ALERT_MESSAGE,
  openNativeRoute,
  resolveAlertNativeRoute,
} from "../lib/openNotificationAction";
import { NotificationRowListSkeleton } from "../components/NotificationRowListSkeleton";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  MAX_FONT_SCALE,
  type MobileColors,
  mobileSpace,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";

const PAGE_SIZE = 25;

// Every alert, archived on an older build or not: the screen is a record of
// what happened (item 63), with no filters, search, read controls or archive.
const LIST_PARAMS: Pick<MobileNotificationsListParams, "archived"> = { archived: "any" };

type ListItem =
  | { kind: "group"; key: string; label: string }
  | { kind: "alert"; key: string; notification: MobileNotification; first: boolean };

export default function NotificationsScreen() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const isFocused = useIsFocused();
  // One page in every pose, the iPhone Duo's open screen too: a pane beside
  // the list only repeated the alert (owner, 2026-11-21).
  const alertsRouteOptions = useMemo(
    () => createDetailStackOptions(mobileColors, "Alerts", { largeTitle: true }),
    [mobileColors],
  );

  const bootstrapQuery = useBootstrap(accessToken);
  const linkedEmployeeId = bootstrapQuery.data?.linkedEmployee?.id ?? null;
  const canApproveShiftRequests = Boolean(bootstrapQuery.data?.permissions.canApproveShiftRequests);

  const queryKey = mobileQueryKeys.notifications(accessToken, {
    filter: "all",
    search: "",
    pageSize: PAGE_SIZE,
  });
  const notificationsQuery = useInfiniteQuery({
    queryKey,
    enabled: Boolean(accessToken),
    initialPageParam: null as { createdAt: string; id: string } | null,
    queryFn: async ({ pageParam, signal }) =>
      getNotifications(
        accessToken!,
        {
          limit: PAGE_SIZE,
          ...LIST_PARAMS,
          cursorCreatedAt: pageParam?.createdAt,
          cursorId: pageParam?.id,
        },
        signal,
      ),
    getNextPageParam: (lastPage) =>
      lastPage.notifications.length >= PAGE_SIZE ? lastPage.nextCursor : null,
  });

  // Alerts are addressed by role at send time, but a role can change after one
  // is sent: an approver who has since become a regular user would otherwise
  // keep a backlog of other people's approval requests they can no longer act
  // on. Filtered here rather than server-side so a re-promotion restores them.
  const notifications = useMemo(
    () =>
      filterNotificationsForViewer(
        notificationsQuery.data?.pages.flatMap((page) => page.notifications) ?? [],
        { canApproveShiftRequests: canApproveShiftRequests },
      ),
    [canApproveShiftRequests, notificationsQuery.data],
  );

  // What was unread when it reached the screen keeps its dot for the visit,
  // though looking marks it read so the bell's count clears.
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());
  const marking = useRef(false);

  const markRead = useCallback(
    (ids: ReadonlySet<string>) => {
      const now = new Date().toISOString();
      queryClient.setQueryData<InfiniteData<MobileNotificationsResponse>>(queryKey, (current) =>
        current
          ? {
              ...current,
              pages: current.pages.map((page) => ({
                ...page,
                notifications: page.notifications.map((entry) =>
                  ids.has(entry.id) && !entry.readAt ? { ...entry, readAt: now } : entry,
                ),
              })),
            }
          : current,
      );
    },
    [queryKey],
  );

  // Looking at the screen counts as seeing everything on it. Mark all skips
  // archived alerts, so one archived unread on an older build is marked by id.
  useEffect(() => {
    if (!accessToken || !isFocused || marking.current) return;
    const unread = notifications.filter((entry) => !entry.readAt);
    if (unread.length === 0) return;
    const ids = new Set(unread.map((entry) => entry.id));
    const archived = unread.filter((entry) => entry.archivedAt).map((entry) => entry.id);
    setFreshIds((previous) => new Set([...previous, ...ids]));
    markRead(ids);
    marking.current = true;
    Promise.all([
      markAllNotificationsRead(accessToken),
      archived.length > 0
        ? bulkUpdateNotifications(accessToken, { ids: archived, action: "read" })
        : Promise.resolve(null),
    ])
      .then(([response, archivedResponse]) =>
        setBootstrapUnreadCount(
          queryClient,
          accessToken,
          archivedResponse?.unreadCount ?? response.unreadCount,
        ),
      )
      .catch(() => {
        // The dots still show; the bell catches up on the next visit.
      })
      .finally(() => {
        marking.current = false;
      });
  }, [accessToken, isFocused, markRead, notifications]);

  const largeTitle = useLargeTitleCollapse();
  const manualRefresh = useManualRefresh(async () => {
    await notificationsQuery.refetch();
  });

  const { session } = useSessionState();
  const handleRealtimeChange = useCallback(() => {
    // Past the first page a refetch would drop what Show older loaded, so a
    // new alert waits for the next visit there.
    if (notifications.length <= PAGE_SIZE) void notificationsQuery.refetch();
  }, [notifications.length, notificationsQuery]);
  useMobileNotificationsRealtimeTick({
    userId: session?.user?.id ?? null,
    onChange: handleRealtimeChange,
  });

  const contentState = useMobileContentState({
    hasData: notificationsQuery.data !== undefined,
    isEmpty: notifications.length === 0,
    isLoading: notificationsQuery.isLoading,
    error: notificationsQuery.error,
  });

  const [openedChange, setOpenedChange] = useState<{
    days: ShiftChangeAlertDay[];
    notification: MobileNotification;
  } | null>(null);

  const handleRowPress = useCallback(
    (notification: MobileNotification) => {
      // A shift change with its days opens to Before and After, as on the web.
      const days = shiftChangeAlertDays(notification);
      if (days.length > 0) {
        setOpenedChange({ days, notification });
        return;
      }
      const route = resolveAlertNativeRoute(notification, linkedEmployeeId);
      if (route) {
        openNativeRoute(route);
      } else {
        pushToast({ tone: "info", message: WEB_ONLY_ALERT_MESSAGE });
      }
    },
    [linkedEmployeeId, pushToast],
  );

  const openChangedSchedule = useCallback(() => {
    if (!openedChange) return;
    const route = resolveAlertNativeRoute(openedChange.notification, linkedEmployeeId);
    setOpenedChange(null);
    if (route) openNativeRoute(route);
  }, [linkedEmployeeId, openedChange]);

  const listItems = useMemo<ListItem[]>(() => {
    if (contentState.kind !== "ready") return [];
    const now = new Date();
    return groupAlertsByDay(notifications, now).flatMap((group) => [
      { kind: "group" as const, key: `group-${group.key}`, label: group.label },
      ...group.items.map((notification, index) => ({
        kind: "alert" as const,
        key: notification.id,
        notification,
        first: index === 0,
      })),
    ]);
  }, [contentState.kind, notifications]);

  const now = new Date();

  return (
    <Screen
      onScroll={largeTitle.onScroll}
      onScrollBeginDrag={largeTitle.onScrollBeginDrag}
      bottomPaddingMode="stack"
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      scrollEnabled
      list={{
        data: listItems,
        keyExtractor: (item) => item.key,
        renderItem: (item) =>
          item.kind === "group" ? (
            <Text
              accessibilityRole="header"
              maxFontSizeMultiplier={MAX_FONT_SCALE}
              style={styles.groupLabel}
            >
              {item.label}
            </Text>
          ) : (
            <View>
              {item.first ? null : <View style={styles.divider} />}
              <NotificationRow
                fresh={freshIds.has(item.notification.id) || !item.notification.readAt}
                notification={item.notification}
                onPress={() => handleRowPress(item.notification)}
                time={formatAlertTime(item.notification.createdAt, now)}
              />
            </View>
          ),
        headerGap: mobileSpace.md,
        listFooter: notificationsQuery.hasNextPage ? (
          <View style={styles.loadMore}>
            <Button
              compact
              inline
              tone="secondary"
              label="Show older"
              loading={notificationsQuery.isFetchingNextPage}
              onPress={() => notificationsQuery.fetchNextPage()}
            />
          </View>
        ) : null,
      }}
    >
      <View style={styles.headerArea}>
        <Stack.Screen options={alertsRouteOptions} />
        {contentState.kind === "loading" && contentState.showSkeleton ? (
          <NotificationRowListSkeleton />
        ) : null}
      </View>

      {contentState.kind === "loading" ? null : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load alerts"
          variant="centered"
          onAction={() => notificationsQuery.refetch()}
        />
      ) : contentState.kind === "empty" ? (
        <EmptyStateCard fillScreen scene="alerts-none" title="No alerts yet" />
      ) : null}
      <ShiftChangeAlertSheet
        days={openedChange?.days ?? null}
        onDismiss={() => setOpenedChange(null)}
        onOpenSchedule={openChangedSchedule}
      />
    </Screen>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    headerArea: {
      gap: mobileSpace.md,
    },
    groupLabel: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textMuted,
      paddingHorizontal: getScreenGutter(),
      paddingTop: mobileSpace.md,
      paddingBottom: mobileSpace.xs,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
      marginHorizontal: getScreenGutter(),
    },
    loadMore: {
      marginHorizontal: getScreenGutter(),
      marginTop: mobileSpace.lg,
      marginBottom: mobileSpace.md,
    },
  });
