import { Platform, Share } from "react-native";

export const APP_LOCK_DESCRIPTION = "Keeps others out of the app when your phone is unlocked.";

/** Apple Calendar's subscribe link opens only on iOS. */
export const CAN_OPEN_APPLE_CALENDAR = Platform.OS === "ios";

/** Shares a link: iOS shares the URL, Android's share sheet needs it as text. */
export async function shareLink(url: string): Promise<void> {
  await Share.share({ url, message: Platform.OS === "android" ? url : undefined });
}
