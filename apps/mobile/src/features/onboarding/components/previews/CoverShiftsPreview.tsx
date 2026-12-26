import { Fragment, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileShiftRequest } from "@dubgrid/contracts";
import { REQUEST_SECTION_TITLES, soonestShiftDate } from "@dubgrid/domain";
import { AppText } from "../../../../shared/components/AppText";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { PaneSearch } from "../../../../shared/layout/PaneSearch";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../../shared/theme/tokens";
import { RequestCardActions } from "../../../shift-requests/components/RequestCardActions";
import {
  RequestDetailHeading,
  ShiftRosterList,
  describeRequestAsked,
  requestDays,
  shiftRosterTitle,
} from "../../../shift-requests/components/RequestDetail";
import {
  PastRequestsButton,
  RequestListSection,
} from "../../../shift-requests/components/RequestListSection";
import { RequestListRow } from "../../../shift-requests/components/RequestListRow";
import { RequestTiles } from "../../../shift-requests/components/RequestTiles";
import { buildDayRoster, withRequestParties } from "../../../shift-requests/lib/day-roster";
import { requestParties } from "../../../shift-requests/lib/request-parties";
import { REQUEST_SEARCH_PLACEHOLDER } from "../../../shift-requests/lib/request-search-placeholder";
import { formatRequestRowWhen } from "../../../shift-requests/lib/request-shift-label";
import {
  RequestCard,
  buildRequestActions,
  describeRequestHeading,
} from "../../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestsStyles } from "../../../shift-requests/screens/requestsScreenStyles";
import { DuoPane } from "./DuoHomePreview";
import { OpenDuoFrame, PhoneFrame } from "./PreviewFrames";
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
  const { today, needsYou } = useMemo(() => {
    const day = getPreviewToday();
    return { today: day, needsYou: buildPreviewNeedsYou(day) };
  }, []);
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
      detail={
        <DuoPane detail>
          <SwapDetail request={swap} today={today} />
        </DuoPane>
      }
      list={
        <DuoPane detail>
          {title}
          <PaneSearch placeholder={REQUEST_SEARCH_PLACEHOLDER} onChange={noop} />
          {page}
          <View style={styles.spacer} />
          <PastRequestsButton onPress={noop} />
        </DuoPane>
      }
      tab="requests"
    />
  );
}

/** The swap as the Duo's right pane opens it, then who works its two days. */
function SwapDetail({ request, today }: { request: MobileShiftRequest; today: string }) {
  const now = useMemo(() => new Date(`${today}T09:41:00`), [today]);
  const rosters = useMemo(() => {
    const entries = buildPreviewSwapRoster(today);
    const parties = requestParties(request, PREVIEW_REQUEST_EMPLOYEE_ID);
    return requestDays(request).map((day) => ({
      date: day.date,
      shifts: withRequestParties(
        buildDayRoster(entries, day.date, day.shifts),
        parties.filter((party) => party.date === day.date),
      ),
    }));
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
        <RequestDetailHeading
          asked={describeRequestAsked(request, PREVIEW_REQUEST_EMPLOYEE_ID, null, null)}
          heading={describeRequestHeading(request, PREVIEW_REQUEST_EMPLOYEE_ID)}
          request={request}
        />
        <RequestCard
          linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
          now={now}
          request={request}
          timeZone={null}
        />
        {rosters.map((day) => (
          <ShiftRosterList
            key={day.date}
            shifts={day.shifts}
            title={shiftRosterTitle(day.date, now, null)}
          />
        ))}
      </View>
      <RequestCardActions actions={actions} />
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    gap: mobileSpace.lg,
    paddingTop: mobileSpace.md,
  },
  // Scrolls under the answers in the app, so here it ends where they start.
  detail: {
    flex: 1,
    minHeight: 0,
    overflow: "hidden",
    gap: mobileSpace.lg,
  },
  spacer: {
    flex: 1,
  },
});
