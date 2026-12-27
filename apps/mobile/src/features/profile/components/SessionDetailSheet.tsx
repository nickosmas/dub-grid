import { useState } from "react";
import type { MobileProfileSession } from "@dubgrid/contracts";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ProfileInfoRow, ProfileList } from "./ProfilePrimitives";
import {
  formatSessionDeviceLabel,
  formatSessionClient,
  formatSessionLocation,
  formatSessionPlatformName,
  formatSessionTimestamp,
  sessionPlatformIcon,
} from "./session-format";

/**
 * Everything known about one signed-in device, plus the way to sign it out.
 *
 * The list row used to carry all of this at once — label, Current badge,
 * last-active line, an `appVersion - ipAddress` meta line and a Revoke button —
 * which left every row cramped and the revoke button sitting one mis-tap away
 * from a scroll. The row now carries a name and a timestamp; the rest lives
 * here, where there is room to label each value.
 */
export function SessionDetailSheet({
  session: openSession,
  revoking,
  onDismiss,
  onRevoke,
}: {
  /** `null` closes the sheet, which keeps drawing the last session until it is gone. */
  session: MobileProfileSession | null;
  revoking: boolean;
  onDismiss: () => void;
  onRevoke: (session: MobileProfileSession) => void;
}) {
  const [session, setSession] = useState(openSession);
  if (openSession && openSession !== session) setSession(openSession);

  return (
    <BottomSheetModal
      // Signing this device out from its own detail sheet would drop the
      // user mid-flow with a sheet still open. The bulk sheet's "Sign out
      // everywhere" is the deliberate way to do that.
      footer={
        session && !session.isCurrent ? (
          <SheetActions>
            <Button
              label="Sign out"
              loading={revoking}
              onPress={() => onRevoke(session)}
              tone="danger"
            />
          </SheetActions>
        ) : null
      }
      header={
        <SheetHeader
          subtitle={session?.isCurrent ? "This device" : undefined}
          title={session ? formatSessionDeviceLabel(session) : "Device"}
        />
      }
      scrollable
      visible={openSession != null}
      onDismiss={onDismiss}
    >
      {session ? (
        <ProfileList>
          <ProfileInfoRow
            iconName={sessionPlatformIcon(session.platform)}
            label="Platform"
            value={formatSessionPlatformName(session.platform)}
          />
          <ProfileInfoRow
            iconName="appVersion"
            label={session.platform === "web" ? "Browser" : "App"}
            value={formatSessionClient(session)}
          />
          <ProfileInfoRow
            iconName="domain"
            label="IP address"
            value={formatSessionLocation(session)}
          />
          <ProfileInfoRow
            iconName="signIn"
            label="First signed in"
            value={formatSessionTimestamp(session.createdAt)}
          />
          <ProfileInfoRow
            iconName="time"
            isLast
            label="Last active"
            value={formatSessionTimestamp(session.lastActiveAt)}
          />
        </ProfileList>
      ) : null}
    </BottomSheetModal>
  );
}
