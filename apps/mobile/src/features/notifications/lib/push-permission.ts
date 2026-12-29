import type * as Notifications from "expo-notifications";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import { Platform } from "react-native";

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * Web has no push at all, Expo Go dropped remote push in SDK 53, and an iOS
 * simulator cannot mint a push token: asking it to only raises a library
 * warning on every launch.
 */
export const pushUnsupported =
  Platform.OS === "web" || isExpoGo || (Platform.OS === "ios" && !Device.isDevice);

export type PushPermissionState = "unsupported" | "undetermined" | "denied" | "granted";

/** Android 13 (API 33) is the first to ask; older versions grant at install. */
const ANDROID_FIRST_PROMPT_API = 33;

/**
 * Whether the OS has a notifications prompt to show at all. Narrower than
 * push on Android (12 and older never ask) and wider on an iOS simulator,
 * which shows the prompt though it can't mint a push token.
 */
export function osCanPromptForNotifications(
  platform: string = Platform.OS,
  version: string | number = Platform.Version,
): boolean {
  if (platform === "web" || isExpoGo) return false;
  if (platform === "android") return Number(version) >= ANDROID_FIRST_PROMPT_API;
  return platform === "ios";
}

async function loadNotificationsForPrompt(): Promise<typeof Notifications | null> {
  if (!osCanPromptForNotifications()) return null;
  return await import("expo-notifications");
}

/**
 * The device's answer to the notifications prompt, read where the OS can
 * ask: `undetermined` only while the prompt can still be shown.
 */
export async function getPromptPermissionState(): Promise<PushPermissionState> {
  const notifications = await loadNotificationsForPrompt();
  if (!notifications) return "unsupported";
  return resolvePermissionState(toPermissionSnapshot(await notifications.getPermissionsAsync()));
}

/** Shows the OS prompt where it can be shown, and reports the answer. */
export async function requestPromptPermission(): Promise<PushPermissionState> {
  const notifications = await loadNotificationsForPrompt();
  if (!notifications) return "unsupported";
  return resolvePermissionState(
    toPermissionSnapshot(await notifications.requestPermissionsAsync()),
  );
}

export class MissingPushProjectIdError extends Error {
  constructor() {
    super(
      "This build has no Expo project id, so it cannot register for push. " +
        "Set expo.extra.eas.projectId in apps/mobile/app.json (or EAS_PROJECT_ID " +
        "in the build profile) and rebuild.",
    );
    this.name = "MissingPushProjectIdError";
  }
}

/**
 * The project identity a release build mints its push token against.
 *
 * `getExpoPushTokenAsync()` resolves this itself in a development client and
 * throws a generic library error in a standalone build that has none, which
 * reads as a push bug rather than a missing setting. Resolving it here names
 * the setting instead, and the value travels in the token request so both
 * paths agree.
 */
export function resolveExpoProjectId(): string | null {
  const config = Constants.expoConfig as
    { extra?: { eas?: { projectId?: unknown } } } | null | undefined;
  const fromConfig = config?.extra?.eas?.projectId;
  if (typeof fromConfig === "string" && fromConfig.length > 0) return fromConfig;

  const legacy = (Constants as unknown as { easConfig?: { projectId?: unknown } }).easConfig
    ?.projectId;
  if (typeof legacy === "string" && legacy.length > 0) return legacy;

  return null;
}

export type NotificationPermissionSnapshot = {
  canAskAgain?: boolean;
  granted?: boolean;
};

// Lazy-loaded so importing this module in Expo Go doesn't trigger
// expo-notifications' import-time "remote push removed in SDK 53" error.
export async function loadNotifications(): Promise<typeof Notifications | null> {
  if (pushUnsupported) return null;
  return await import("expo-notifications");
}

/**
 * Stops this phone receiving push without asking the server, so signing out
 * offline is quiet at once. The next registration turns it back on. The
 * library's own renewal goes too, or the next launch would turn push on again.
 */
export async function stopPushOnDevice(): Promise<void> {
  const notifications = await loadNotifications();
  if (!notifications) return;
  await Promise.allSettled([
    notifications.setAutoServerRegistrationEnabledAsync(false),
    notifications.unregisterForNotificationsAsync(),
  ]);
}

export function toPermissionSnapshot(
  permissions: Notifications.NotificationPermissionsStatus,
): NotificationPermissionSnapshot {
  return permissions as unknown as NotificationPermissionSnapshot;
}

export function resolvePermissionState(
  permissions: NotificationPermissionSnapshot | "unsupported",
): PushPermissionState {
  if (permissions === "unsupported") {
    return "unsupported";
  }

  if (permissions.granted) {
    return "granted";
  }

  return permissions.canAskAgain ? "undetermined" : "denied";
}
