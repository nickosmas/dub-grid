import { Fragment, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileShiftRequest } from "@dubgrid/contracts";
import { REQUEST_SECTION_TITLES, soonestShiftDate } from "@dubgrid/domain";
import { AppText } from "../../../../shared/components/AppText";
import { getFootPillInset, getScreenGutter } from "../../../../shared/components/screen-layout";
import { PaneSearch } from "../../../../shared/layout/PaneSearch";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../../shared/theme/tokens";
import { CALM_PILL_HEIGHT } from "../../../calm-home/components/CalmPill";
import { RequestCardActions } from "../../../shift-requests/components/RequestCardActions";
import { RequestPaneView } from "../../../shift-requests/components/RequestSheet";
import {
  PastRequestsButton,
  RequestListSection,
} from "../../../shift-requests/components/RequestListSection";
import { RequestListRow } from "../../../shift-requests/components/RequestListRow";
import { RequestTiles } from "../../../shift-requests/components/RequestTiles";
import { buildWorkingShifts } from "../../../shift-requests/lib/day-roster";
import { requestDays } from "../../../shift-requests/lib/request-parties";
import { REQUEST_SEARCH_PLACEHOLDER } from "../../../shift-requests/lib/request-search-placeholder";
import { formatRequestRowWhen } from "../../../shift-requests/lib/request-shift-label";
import { buildRequestActions } from "../../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestsStyles } from "../../../shift-requests/screens/requestsScreenStyles";
import { DUO_OPEN, OpenDuoFrame, PhoneFrame } from "./PreviewFrames";
import {
  PREVIEW_REQUEST_EMPLOYEE_ID,
  buildPreviewNeedsYou,
  buildPreviewSwapRoster,
  getPreviewToday,
} from "./sample-data";

const noop = () => undefined;
// What else a staff member's tab holds beside what waits on them.
const OPEN_SHIFTS = 2;
const YOUR_REQUESTS = 1;
// The open Duo's safe area at its foot, where only the home indicator stands.
const DUO_HOME_INDICATOR = 34;
// Where iOS starts a large title in the list half, under the navigation bar.
const LARGE_TITLE_TOP = 84;

/**
 * The Requests tab as a staff member has it (`shift-requests/screens/RequestsScreen.tsx`):
 * a tile for each kind with its count, then the soonest of the first kind as
 * rows, here two teammates asking you. On the open iPhone Duo the swap is
 * opened in the right pane, its Decline and Accept at the pane's foot.
 */
export function CoverShiftsPreview() {
  const split = useSplitLayout();
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const requestsStyles = useMemo(
    () => createRequestsStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const onDuo = split !== null;
  const { today, needsYou } = useMemo(() => {
    const day = getPreviewToday();
    const waiting = buildPreviewNeedsYou(day);
    // Past requests floats over a second row in the Duo's shorter list.
    return { today: day, needsYou: onDuo ? waiting.slice(0, 1) : waiting };
  }, [onDuo]);
  const swap = needsYou[0]!;

  const page = (
    <View style={requestsStyles.section}>
      <RequestTiles
        tiles={[
          { key: "needs-you", count: needsYou.length },
          { key: "open-shifts", count: OPEN_SHIFTS },
          { key: "yours", count: YOUR_REQUESTS },
        ]}
        onOpen={noop}
      />
      <RequestListSection plain title={REQUEST_SECTION_TITLES["needs-you"]}>
        <View style={requestsStyles.plainRows}>
          {needsYou.map((request, index) => (
            <Fragment key={request.id}>
              {index > 0 ? (
                <View style={[requestsStyles.plainDivider, requestsStyles.plainDividerPastFace]} />
              ) : null}
              <RequestListRow
                absenceName={null}
                isPast={false}
                linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
                needsYou
                request={request}
                section="needs-you"
                selected={split !== null && request === swap}
                showsArea={false}
                showsFace
                todayDate={today}
                when={formatRequestRowWhen(soonestShiftDate(request), today)}
                onPress={noop}
              />
            </Fragment>
          ))}
        </View>
      </RequestListSection>
    </View>
  );
  // The tab's large title, as iOS draws it over the list, at the ramp's largest step.
  const title = (
    <AppText accessibilityRole="header" variant="display">
      Requests
    </AppText>
  );

  if (!split) {
    return (
      <PhoneFrame testID="preview-requests-phone">
        <View style={[styles.page, { paddingHorizontal: getScreenGutter() }]}>
          {title}
          {page}
        </View>
      </PhoneFrame>
    );
  }

  return (
    <OpenDuoFrame
      detail={<SwapDetail request={swap} today={today} />}
      list={
        <View style={styles.list}>
          <View style={styles.title}>{title}</View>
          <View style={styles.search}>
            <PaneSearch placeholder={REQUEST_SEARCH_PLACEHOLDER} onChange={noop} />
          </View>
          {page}
          <View style={styles.pastRequests}>
            <PastRequestsButton onPress={noop} />
          </View>
        </View>
      }
      tab="requests"
    />
  );
}

/** The swap as the Duo's right pane opens it: the phone's card, with who else works its shifts. */
function SwapDetail({ request, today }: { request: MobileShiftRequest; today: string }) {
  const mobileColors = useMobileColors();
  const now = useMemo(() => new Date(`${today}T09:41:00`), [today]);
  const working = useMemo(() => {
    const entries = buildPreviewSwapRoster(today);
    const parties = new Set(
      [request.requesterEmpId, request.targetEmpId].filter((id) => id != null),
    );
    return {
      days: requestDays(request)
        .map((day) => ({
          date: day.date,
          shifts: buildWorkingShifts(entries, day.date, day.shifts, parties),
        }))
        .filter((day) => day.shifts.length > 0),
      hidden: false,
    };
  }, [request, today]);
  const actions = buildRequestActions(request, {
    canApprove: false,
    linkedEmployeeId: PREVIEW_REQUEST_EMPLOYEE_ID,
    onAction: noop,
    pendingAction: null,
  });

  return (
    <>
      <View style={styles.detail}>
        <RequestPaneView
          absenceName={null}
          answerable
          item={{ kind: "request", request }}
          linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
          now={now}
          timeZone={null}
          viewerCanApprove={false}
          working={working}
        />
      </View>
      <View style={[styles.answers, { borderTopColor: mobileColors.borderSubtle }]}>
        <RequestCardActions actions={actions} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: mobileSpace.lg,
    paddingTop: mobileSpace.md,
  },
  // Under the navigation bar's height, as iOS stands a large title.
  list: {
    flex: 1,
    paddingTop: LARGE_TITLE_TOP,
    paddingHorizontal: getScreenGutter(),
  },
  // Floats at the page's foot, as `PastRequestsPill` does.
  pastRequests: {
    position: "absolute",
    top: DUO_OPEN.height - DUO_HOME_INDICATOR - mobileSpace.md - CALM_PILL_HEIGHT,
    left: getScreenGutter() + getFootPillInset(),
    right: getScreenGutter() + getFootPillInset(),
  },
  title: {
    marginLeft: -mobileSpace.xs,
    marginBottom: mobileSpace.sm,
  },
  search: {
    marginBottom: mobileSpace.md + mobileSpace["2xl"],
  },
  // Scrolls under the answers in the app, so here it ends where they start.
  detail: {
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
    paddingTop: mobileSpace["2xl"],
    paddingHorizontal: getScreenGutter(),
  },
  answers: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: mobileSpace.md,
    paddingBottom: DUO_HOME_INDICATOR,
    paddingHorizontal: getScreenGutter(),
  },
});
