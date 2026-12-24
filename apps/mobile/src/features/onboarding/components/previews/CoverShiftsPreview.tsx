import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import {
  REQUEST_SECTION_TITLES,
  describeShiftRequest,
  describeShiftRequestPill,
  soonestShiftDate,
} from "@dubgrid/domain";
import { AppText } from "../../../../shared/components/AppText";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../../shared/theme/tokens";
import { RequestCardActions } from "../../../shift-requests/components/RequestCardActions";
import { RequestListSection } from "../../../shift-requests/components/RequestListSection";
import { RequestListRow } from "../../../shift-requests/components/RequestListRow";
import { RequestTiles } from "../../../shift-requests/components/RequestTiles";
import { lowerFirst } from "../../../shift-requests/components/RequestTicket";
import { formatRequestRowWhen } from "../../../shift-requests/lib/request-shift-label";
import { RequestCard, buildRequestActions } from "../../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestsStyles } from "../../../shift-requests/screens/requestsScreenStyles";
import { DuoPane } from "./DuoHomePreview";
import { OpenDuoFrame, PhoneFrame } from "./PreviewFrames";
import {
  PREVIEW_REQUEST_EMPLOYEE_ID,
  buildPreviewApprovalSwap,
  getPreviewToday,
} from "./sample-data";

const answers = { onAction: () => undefined, pendingAction: null };

/**
 * The Requests tab as a manager has it (`shift-requests/screens/RequestsScreen.tsx`):
 * a tile for the swap waiting on them and one for an open shift, over the swap
 * as the page's row. On a phone the page stands in a phone; on the open iPhone
 * Duo the swap is opened in the right pane beside the list, its answers at the
 * pane's foot, as the app has it.
 */
export function CoverShiftsPreview() {
  const split = useSplitLayout();
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const requestsStyles = useMemo(
    () => createRequestsStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const { today, swap } = useMemo(() => {
    const day = getPreviewToday();
    return { today: day, swap: buildPreviewApprovalSwap(day) };
  }, []);
  const now = useMemo(() => new Date(), []);
  const actions = buildRequestActions(swap, {
    canApprove: true,
    linkedEmployeeId: PREVIEW_REQUEST_EMPLOYEE_ID,
    ...answers,
  });

  const page = (
    <View style={requestsStyles.section}>
      <RequestTiles
        tiles={[
          { key: "needs-you", count: 1 },
          { key: "open-shifts", count: 1 },
        ]}
        onOpen={() => undefined}
      />
      <RequestListSection plain title={REQUEST_SECTION_TITLES["needs-you"]}>
        <View style={requestsStyles.plainRows}>
          <RequestListRow
            absenceName={null}
            isPast={false}
            linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
            needsYou
            request={swap}
            selected={split !== null}
            showsArea={false}
            showsFace
            todayDate={today}
            when={formatRequestRowWhen(soonestShiftDate(swap), today)}
            onPress={() => undefined}
          />
        </View>
      </RequestListSection>
    </View>
  );
  const title = (
    <AppText accessibilityRole="header" variant="screenTitle">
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

  const copy = describeShiftRequest(swap, PREVIEW_REQUEST_EMPLOYEE_ID);
  return (
    <OpenDuoFrame
      detail={
        <DuoPane detail>
          <View style={styles.heading}>
            <AppText variant="screenTitle">
              {describeShiftRequestPill(swap.type, "open").label}
            </AppText>
            <AppText tone="secondary">{`${copy.title} ${lowerFirst(copy.subtitle)}`}</AppText>
          </View>
          <RequestCard
            linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
            now={now}
            request={swap}
            timeZone={null}
            viewerCanApprove
          />
          <View style={styles.spacer} />
          <RequestCardActions actions={actions} />
        </DuoPane>
      }
      list={
        <DuoPane>
          {title}
          {page}
        </DuoPane>
      }
      tab="swap"
      tools={["search"]}
    />
  );
}

const styles = StyleSheet.create({
  page: {
    gap: mobileSpace.lg,
    paddingTop: mobileSpace.md,
  },
  heading: {
    gap: mobileSpace.xs,
  },
  spacer: {
    flex: 1,
  },
});
