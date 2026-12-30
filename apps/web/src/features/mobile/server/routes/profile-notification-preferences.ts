import { NextResponse, type NextRequest } from "next/server";
import {
  mobileNotificationPreferencesResponseSchema,
  mobileNotificationPreferencesUpdateBodySchema,
  type MobileNotificationPreferences,
} from "@dubgrid/contracts";
import {
  fetchNotificationPreferences,
  saveNotificationPreferences,
} from "@/features/account/server";
import {
  PHONE_ACCOUNT_CATEGORIES,
  storedPreference,
  type NotificationPreferenceChannels,
  type NotificationPreferenceMap,
  type StoredNotificationPreferences,
} from "@/features/account/shared/preferences";
import { requireMobileAuth } from "@/features/mobile/server";

const DEFAULT_PREFS: MobileNotificationPreferences = {
  schedule: { in_app: true, email: false },
  shift_requests: { in_app: true, email: false },
  system: { in_app: true, email: false },
};

type Channel = keyof NotificationPreferenceChannels;

function normalizeMobileNotificationPreferences(
  prefs: StoredNotificationPreferences,
): MobileNotificationPreferences {
  const read = (category: "schedule" | "shift_requests", channel: Channel) =>
    storedPreference(prefs, category, channel) ?? DEFAULT_PREFS[category][channel];
  // One row on the phone for two on the web: on while either is.
  const account = (channel: Channel) =>
    PHONE_ACCOUNT_CATEGORIES.some(
      (category) => storedPreference(prefs, category, channel) ?? DEFAULT_PREFS.system[channel],
    );
  return {
    schedule: { in_app: read("schedule", "in_app"), email: read("schedule", "email") },
    shift_requests: {
      in_app: read("shift_requests", "in_app"),
      email: read("shift_requests", "email"),
    },
    system: { in_app: account("in_app"), email: account("email") },
  };
}

/**
 * The phone sends every row on each save, so its account row reaches the two
 * web categories only when it changed; otherwise a save about the schedule
 * would flatten a difference someone set on the web.
 */
function toStoredPreferences(
  sent: MobileNotificationPreferences,
  stored: StoredNotificationPreferences,
): NotificationPreferenceMap {
  const shown = normalizeMobileNotificationPreferences(stored).system;
  const next: NotificationPreferenceMap = {
    schedule: sent.schedule,
    shift_requests: sent.shift_requests,
  };
  for (const category of PHONE_ACCOUNT_CATEGORIES) {
    const choice = (channel: Channel) =>
      sent.system[channel] !== shown[channel]
        ? sent.system[channel]
        : (storedPreference(stored, category, channel) ?? DEFAULT_PREFS.system[channel]);
    next[category] = { in_app: choice("in_app"), email: choice("email") };
  }
  return next;
}

export async function GET(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return auth.response;

  const prefs = await fetchNotificationPreferences(auth.user.id);

  return NextResponse.json(
    mobileNotificationPreferencesResponseSchema.parse({
      prefs: normalizeMobileNotificationPreferences(prefs),
    }),
  );
}

export async function PUT(req: NextRequest) {
  const auth = await requireMobileAuth(req);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "That didn't go through. Try again." }, { status: 400 });
  }

  const parsed = mobileNotificationPreferencesUpdateBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Check the notification settings and try again." },
      { status: 400 },
    );
  }

  const stored = await fetchNotificationPreferences(auth.user.id);
  const prefs = await saveNotificationPreferences(
    auth.user.id,
    toStoredPreferences(parsed.data.prefs, stored),
  );

  return NextResponse.json(
    mobileNotificationPreferencesResponseSchema.parse({
      prefs: normalizeMobileNotificationPreferences(prefs),
    }),
  );
}
