import { useQuery } from "@tanstack/react-query";
import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import { groupPastByPeriod, peopleRequestDay, peopleRequestSettledAt } from "@dubgrid/domain";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { Screen } from "../../../shared/components/Screen";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { useFoldEntering } from "../../../shared/layout/FoldFade";
import { SplitView, useSplitLayout } from "../../../shared/layout/SplitView";
import { getManagementUsers, getPeople } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import {
  createDetailStackOptions,
  createSplitTopLevelStackOptions,
} from "../../../shared/navigation/top-level-stack";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useOrgToday } from "../../auth/hooks/useOrgToday";
import {
  PAST_REQUESTS_PILL_CLEARANCE,
  PastRequestsPill,
  RequestPeriodSection,
} from "../../shift-requests/components/RequestListSection";
import { PeopleRequestList } from "../components/PeopleRequestRow";
import {
  PeopleRequestActions,
  PeopleRequestBody,
  PeopleRequestHeading,
} from "../components/PeopleRequestSheet";
import { PersonListSkeleton } from "../components/PersonListSkeleton";
import { usePeopleRequests } from "../hooks/usePeopleRequests";
import { usePeopleRequestSheet } from "../hooks/usePeopleRequestSheet";
import { requesterFace } from "../lib/requesterFace";

/** Everyone's account requests: those waiting, or on a page of their own the past ones. */
export default function PeopleRequestsScreen({ view }: { view: "waiting" | "past" }) {
  const mobileColors = useMobileColors();
  const accessToken = useAccessToken();
  const bootstrapQuery = useBootstrap(accessToken);
  const canAnswer = Boolean(bootstrapQuery.data?.permissions.canManageEmployees);
  const { requestId } = useLocalSearchParams<{ requestId?: string }>();
  const isPast = view === "past";
  const title = isPast ? "Past requests" : "Account requests";
  const { waiting, past, waitingQuery, pastQuery, viewerUserId, timeZone, references } =
    usePeopleRequests({ past: true });
  const peopleQuery = useQuery({
    queryKey: mobileQueryKeys.people(accessToken),
    queryFn: ({ signal }) => getPeople(accessToken!, signal),
    enabled: Boolean(accessToken) && canAnswer,
  });
  const managementUsersQuery = useQuery({
    queryKey: mobileQueryKeys.managementUsers(accessToken),
    queryFn: ({ signal }) => getManagementUsers(accessToken!, signal),
    enabled: Boolean(accessToken) && canAnswer,
  });
  const faceOf = (request: MobileProfileChangeRequest) =>
    requesterFace(
      request,
      peopleQuery.data?.people ?? [],
      managementUsersQuery.data?.managementUsers ?? [],
    );
  const { open, cancelOwn, busy, sheet } = usePeopleRequestSheet({
    faceOf,
    viewerUserId,
    timeZone,
    references,
  });

  const query = isPast ? pastQuery : waitingQuery;
  const requests = isPast ? past : waiting;
  const contentState = useMobileContentState({
    hasData: query.data !== undefined,
    isLoading: query.isLoading || bootstrapQuery.isLoading,
    error: query.error ?? bootstrapQuery.error,
  });
  const today = useOrgToday();
  const manualRefresh = useManualRefresh(() =>
    Promise.all([waitingQuery.refetch(), pastQuery.refetch(), peopleQuery.refetch()]),
  );

  const split = useSplitLayout();
  const foldEntering = useFoldEntering(split !== null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const showsSplit = split !== null && requests.length > 0;
  const shown = showsSplit
    ? (requests.find((request) => request.id === pickedId) ?? requests[0]!)
    : null;

  // An alert's request opens once, whether or not someone answered it since.
  const [openedLink, setOpenedLink] = useState<string | null>(null);
  const linked = requestId
    ? [...waiting, ...past].find((request) => request.id === requestId)
    : undefined;
  useEffect(() => {
    if (!linked || openedLink === linked.id) return;
    setOpenedLink(linked.id);
    if (split && requests.includes(linked)) setPickedId(linked.id);
    else open(linked);
  }, [linked, open, openedLink, requests, split]);

  const stackOptions = useMemo(
    () =>
      showsSplit
        ? createSplitTopLevelStackOptions(mobileColors, title, true)
        : createDetailStackOptions(mobileColors, title, { largeTitle: true }),
    [mobileColors, showsSplit, title],
  );
  const listOf = (rows: readonly MobileProfileChangeRequest[]) => (
    <PeopleRequestList
      faceOf={faceOf}
      requests={rows}
      selectedId={shown?.id}
      timeZone={timeZone}
      viewerUserId={viewerUserId}
      onOpen={(request) => (split ? setPickedId(request.id) : open(request))}
    />
  );
  const showsPastPill = !isPast && past.length > 0;

  const listScreen = (
    <Screen
      bottomPaddingMode="tabbed"
      refreshing={manualRefresh.isRefreshing}
      renderOverlay={
        showsPastPill
          ? () => <PastRequestsPill onPress={() => router.push("/(tabs)/people/history")} />
          : undefined
      }
      scrollEnabled={contentState.kind !== "loading"}
      onRefresh={manualRefresh.refresh}
    >
      <Stack.Screen options={stackOptions} />
      {contentState.kind === "loading" ? (
        contentState.showSkeleton ? (
          <PersonListSkeleton />
        ) : null
      ) : contentState.kind === "error" ? (
        <StatusBanner
          actionLabel="Try again"
          body={contentState.message}
          cause={contentState.reason}
          fillScreen
          title="Couldn't load the requests"
          variant="centered"
          onAction={() => {
            void bootstrapQuery.refetch();
            void query.refetch();
          }}
        />
      ) : requests.length === 0 ? (
        <EmptyStateCard
          fillScreen
          scene="requests-none"
          title={isPast ? "No past requests" : "No requests waiting"}
        />
      ) : isPast ? (
        <View>
          {groupPastByPeriod(past, {
            today,
            answeredOn: (request) => peopleRequestDay(peopleRequestSettledAt(request), timeZone),
            hasMore: false,
          }).map((period) => (
            <RequestPeriodSection key={period.key} count={period.count} title={period.title}>
              {listOf(period.items)}
            </RequestPeriodSection>
          ))}
        </View>
      ) : (
        listOf(waiting)
      )}
      {showsPastPill ? <View style={styles.pillClearance} /> : null}
      {sheet}
    </Screen>
  );

  if (!split || !shown) return listScreen;

  const content = { request: shown, face: faceOf(shown), viewerUserId, timeZone, references };
  return (
    <SplitView
      detailBar
      detail={
        <Screen
          key={shown.id}
          bottomPaddingMode="tabbed"
          footer={
            shown.status === "pending" ? (
              <PeopleRequestActions
                busy={busy}
                request={shown}
                viewerUserId={viewerUserId}
                onAnswer={(answer) => open(shown, answer)}
                onCancelOwn={() => cancelOwn(shown)}
              />
            ) : undefined
          }
        >
          <View style={styles.pane}>
            <PeopleRequestHeading {...content} />
            <PeopleRequestBody {...content} />
          </View>
        </Screen>
      }
      entering={foldEntering}
      layout={split}
      list={listScreen}
      listTitle={title}
    />
  );
}

const styles = StyleSheet.create({
  pane: {
    gap: mobileSpace.md,
  },
  pillClearance: {
    height: PAST_REQUESTS_PILL_CLEARANCE,
  },
});
