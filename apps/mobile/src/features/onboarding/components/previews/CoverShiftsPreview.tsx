import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import {
  OpenShiftCard,
  RequestCard,
  buildRequestActions,
  buildVolunteerAction,
} from "../../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestsStyles } from "../../../shift-requests/screens/requestsScreenStyles";
import { OnboardingPreviewStage } from "./OnboardingPreviewStage";
import {
  PREVIEW_EMPLOYEE_ID,
  PREVIEW_REQUEST_EMPLOYEE_ID,
  buildPreviewOpenShift,
  buildPreviewSwapRequest,
  getPreviewToday,
} from "./sample-data";

const previewActions = { onAction: () => undefined, pendingAction: null };

/**
 * Two of the things the slide names, as the Requests tab draws them
 * (`shift-requests/screens/RequestsScreen.tsx`): an open shift to claim and
 * a teammate's swap waiting on you. Two, so they fit the slide at full size;
 * the page's title and tab strip stay behind.
 */
export function CoverShiftsPreview() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const requestsStyles = useMemo(
    () => createRequestsStyles(mobileColors, isDark),
    [mobileColors, isDark],
  );
  const { openShift, swap } = useMemo(() => {
    const today = getPreviewToday();
    return { openShift: buildPreviewOpenShift(today), swap: buildPreviewSwapRequest(today) };
  }, []);
  const now = useMemo(() => new Date(), []);

  return (
    <OnboardingPreviewStage>
      <View style={[styles.content, requestsStyles.section]}>
        <View style={requestsStyles.groupItems}>
          <OpenShiftCard
            claim={buildVolunteerAction(openShift, {
              linkedEmployeeId: PREVIEW_EMPLOYEE_ID,
              ...previewActions,
            })}
            openShift={openShift}
          />
          <RequestCard
            actions={buildRequestActions(swap, {
              canApprove: false,
              linkedEmployeeId: PREVIEW_REQUEST_EMPLOYEE_ID,
              ...previewActions,
            })}
            highlighted={false}
            linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
            now={now}
            request={swap}
            timeZone={null}
          />
        </View>
      </View>
    </OnboardingPreviewStage>
  );
}

// The `Screen` shell's own gutter, so the card is exactly as wide as on Requests.
const styles = StyleSheet.create({
  content: {
    paddingHorizontal: getScreenGutter(),
  },
});
