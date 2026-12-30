export interface NotificationPreferenceChannels {
  in_app: boolean;
  email: boolean;
}

export type NotificationPreferenceMap = Record<string, NotificationPreferenceChannels>;

export type StoredNotificationPreferences = Record<
  string,
  Partial<NotificationPreferenceChannels> | undefined
> | null;

/** What the phone's one "Account and sign-in" row stands for. */
export const PHONE_ACCOUNT_CATEGORIES = ["membership", "account"] as const;

/**
 * Someone's stored choice for a category, undefined when they never made one.
 * The phone used to store its account row as `system`, which no alert reads,
 * so that choice counts until they save again.
 */
export function storedPreference(
  prefs: StoredNotificationPreferences | undefined,
  category: string,
  channel: keyof NotificationPreferenceChannels,
): boolean | undefined {
  const own = prefs?.[category]?.[channel];
  if (own !== undefined) return own;
  return (PHONE_ACCOUNT_CATEGORIES as readonly string[]).includes(category)
    ? prefs?.system?.[channel]
    : undefined;
}
