import type { MobileProfileSession } from "@dubgrid/contracts";
import { ProfileInfoRow, ProfileList } from "./ProfilePrimitives";
import {
  formatSessionClient,
  formatSessionLocation,
  formatSessionPlatformName,
  formatSessionTimestamp,
  sessionPlatformIcon,
} from "./session-format";

/** Everything known about one signed-in device, for `DevicesSheet`. */
export function SessionDetails({ session }: { session: MobileProfileSession }) {
  return (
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
      <ProfileInfoRow iconName="domain" label="IP address" value={formatSessionLocation(session)} />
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
  );
}
