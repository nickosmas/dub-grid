import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { clearSavedStepUpPassword } from "./biometric-step-up";
import { clearPendingSignOut } from "./pending-sign-out-store";
import { getStoredValue, setStoredValue } from "./local-storage";
import { saveStoredPushDevice, saveStoredPushRegistration } from "./session";
import { removeStoredSession } from "./stored-session";

const INSTALL_MARKER_KEY = "dubgrid-mobile-install";

let check: Promise<void> | null = null;

async function clearIfReinstalled(): Promise<void> {
  if (Platform.OS === "web") return;
  const inKeychain = await getStoredValue(INSTALL_MARKER_KEY);
  const inAppStorage = await AsyncStorage.getItem(INSTALL_MARKER_KEY);

  if (!inAppStorage) {
    if (inKeychain) {
      await Promise.all([
        removeStoredSession(),
        clearSavedStepUpPassword(),
        saveStoredPushDevice(null),
        saveStoredPushRegistration(null),
        clearPendingSignOut(),
      ]);
    }
    await AsyncStorage.setItem(INSTALL_MARKER_KEY, "1");
  }
  if (!inKeychain) await setStoredValue(INSTALL_MARKER_KEY, "1", { deviceOnly: true });
}

/**
 * iOS keeps the Keychain when an app is deleted, so a reinstall opened signed
 * in (F-365). The marker is kept in both places and only a delete removes the
 * app's own copy, so the Keychain's copy alone means a new install. With
 * neither, this may be an update from a version without markers, so nobody is
 * signed out.
 */
export function clearSignInFromEarlierInstall(): Promise<void> {
  check ??= clearIfReinstalled().catch(() => undefined);
  return check;
}
