import * as Sentry from "@sentry/react-native";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { scrubBreadcrumb, scrubCrashReport } from "./crash-report-scrub";

const SWITCH_KEY = "dubgrid.error-reporting";

let allowed = true;
let started = false;

/**
 * The Gridmaster's Error Reporting switch as this phone last heard it. Read
 * synchronously because reporting starts before anything else in the app does.
 */
function readSwitch(): boolean {
  try {
    return SecureStore.getItem(SWITCH_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Starts reporting in a release build that was given an address to report to. */
export function startCrashReports(): void {
  const dsn = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? "").trim();
  if (started || !dsn || __DEV__ || Platform.OS === "web") return;
  allowed = readSwitch();
  if (!allowed) return;

  started = true;
  try {
    Sentry.init({
      dsn,
      environment: "production",
      sendDefaultPii: false,
      // Reports are sent when something breaks, never for ordinary use.
      enableAutoSessionTracking: false,
      enableAutoPerformanceTracing: false,
      enableCaptureFailedRequests: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      // The native layers record these on their own, past the scrubbing below.
      enableNetworkBreadcrumbs: false,
      enableUserInteractionBreadcrumbs: false,
      enableMemoryIntrospection: false,
      beforeBreadcrumb: scrubBreadcrumb,
      beforeSend: (event, hint) => (allowed ? scrubCrashReport(event, hint) : null),
    });
    // The web app reports to the same place.
    Sentry.setTag("app", "mobile");
  } catch {
    // Reporting must never be what stops the app from opening.
    started = false;
  }
}

/** For an error the app caught and showed a screen for, which nothing else reports. */
export function reportCrash(error: unknown): void {
  if (started) Sentry.captureException(error);
}

/** Ties reports to an account and organization by id, or to nobody once signed out. */
export function setCrashReportUser(userId: string | null, orgId: string | null): void {
  if (!started) return;
  Sentry.setUser(userId ? { id: userId } : null);
  Sentry.setTag("org_id", orgId ?? "none");
}

/**
 * Turned off, errors stop at once; crashes outside JavaScript stop from the
 * next launch. Turned back on, everything resumes from the next launch.
 */
export async function setCrashReportsAllowed(next: boolean): Promise<void> {
  if (Platform.OS === "web" || next === readSwitch()) return;
  allowed = next;
  if (next) await SecureStore.deleteItemAsync(SWITCH_KEY);
  else await SecureStore.setItemAsync(SWITCH_KEY, "off");
}
