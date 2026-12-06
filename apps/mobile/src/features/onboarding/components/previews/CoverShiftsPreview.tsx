import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { OpenShiftCard, RequestCard } from "../../../shift-requests/screens/RequestsScreen";
import { createStyles as createRequestsStyles } from "../../../shift-requests/screens/requestsScreenStyles";
import { OnboardingPreviewStage } from "./OnboardingPreviewStage";
import {
  PREVIEW_EMPLOYEE_ID,
  PREVIEW_REQUEST_EMPLOYEE_ID,
  buildPreviewOpenShift,
  buildPreviewSwapRequest,
  getPreviewToday,
} from "./sample-data";

const noop = () => undefined;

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
            linkedEmployeeId={PREVIEW_EMPLOYEE_ID}
            onAction={noop}
            openShift={openShift}
            pendingAction={null}
          />
          <RequestCard
            canApprove={false}
            highlighted={false}
            linkedEmployeeId={PREVIEW_REQUEST_EMPLOYEE_ID}
            now={now}
            onAction={noop}
            pendingAction={null}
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
