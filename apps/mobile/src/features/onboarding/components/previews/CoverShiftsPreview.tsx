import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { describeShiftRequest, describeShiftRequestPill } from "@dubgrid/domain";
import { AppText } from "../../../../shared/components/AppText";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace } from "../../../../shared/theme/tokens";
import { RequestCardActions } from "../../../shift-requests/components/RequestCardActions";
import { lowerFirst } from "../../../shift-requests/components/RequestTicket";
import {
  OpenShiftCard,
  RequestCard,
  buildRequestActions,
} from "../../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestsStyles } from "../../../shift-requests/screens/requestsScreenStyles";
import { DuoPane } from "./DuoHomePreview";
import { OpenDuoFrame, PhoneFrame } from "./PreviewFrames";
import {
  PREVIEW_REQUEST_EMPLOYEE_ID,
  buildPreviewApprovalSwap,
  buildPreviewOpenShift,
  getPreviewToday,
} from "./sample-data";

const answers = { onAction: () => undefined, pendingAction: null };

/**
 * The Requests tab as a manager has it (`shift-requests/screens/RequestsScreen.tsx`):
 * an open shift and a swap waiting on their Approve or Reject. On a phone the
 * page stands in a phone; on the open iPhone Duo the swap is opened in the
 * right pane beside the list, its answers at the pane's foot, as the app has it.
 */
export function CoverShiftsPreview() {
  const split = useSplitLayout();
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const requestsStyles = useMemo(
    () => createRequestsStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const { today, openShift, swap } = useMemo(() => {
    const day = getPreviewToday();
    return {
      today: day,
      openShift: buildPreviewOpenShift(day),
      swap: buildPreviewApprovalSwap(day),
    };
  }, []);
  const now = useMemo(() => new Date(), []);
  const actions = buildRequestActions(swap, {
    canApprove: true,
    linkedEmployeeId: PREVIEW_REQUEST_EMPLOYEE_ID,
    ...answers,
  });

  const cards = (onCard: boolean) => (
    <View style={[requestsStyles.section, styles.cards]}>
      <View style={requestsStyles.groupItems}>
        <RequestCard
          actions={onCard ? actions : []}
          highlighted={!onCard}
          linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
          now={now}
          request={swap}
          timeZone={null}
          viewerCanApprove
        />
        <OpenShiftCard openShift={openShift} todayDate={today} />
      </View>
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
          {cards(true)}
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
            highlighted={false}
            linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
            now={now}
            request={swap}
            timeZone={null}
            variant="detail"
            viewerCanApprove
          />
          <View style={styles.spacer} />
          <RequestCardActions actions={actions} />
        </DuoPane>
      }
      list={
        <DuoPane>
          {title}
          {cards(false)}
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
  cards: {
    paddingHorizontal: 0,
  },
  heading: {
    gap: mobileSpace.xs,
  },
  spacer: {
    flex: 1,
  },
});
