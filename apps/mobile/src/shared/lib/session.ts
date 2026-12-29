import { getStoredValue, removeStoredValue, setStoredValue } from "./local-storage";

const LAST_ORG_KEY = "dubgrid-mobile-last-org";
const REMEMBERED_ORGS_KEY = "dubgrid-mobile-remembered-orgs";
const PUSH_DEVICE_KEY = "dubgrid-mobile-push-device";
const PUSH_REGISTRATION_KEY = "dubgrid-mobile-push-registration";
const PUSH_OPTED_OUT_KEY = "dubgrid-mobile-push-opted-out";
const HAS_SEEN_ONBOARDING_KEY = "dubgrid-mobile-has-seen-onboarding";
const INVITED_FIRST_NAME_KEY = "dubgrid-mobile-invited-first-name";
const NOTIFICATIONS_ASK_KEY = "dubgrid-mobile-notifications-ask";

export type StoredPushDevice = {
  expoPushToken: string;
  platform: "ios" | "android";
};

export const secureStoreAdapter = {
  getItem(key: string) {
    return getStoredValue(key);
  },
  setItem(key: string, value: string) {
    return setStoredValue(key, value);
  },
  removeItem(key: string) {
    return removeStoredValue(key);
  },
};

async function loadJsonValue<T>(key: string): Promise<T | null> {
  const raw = await getStoredValue(key);
  if (!raw) return null;

  try {
    return JSON.parse(raw) as T;
  } catch {
    await removeStoredValue(key);
    return null;
  }
}

async function saveJsonValue<T>(key: string, value: T | null): Promise<void> {
  if (value == null) {
    await removeStoredValue(key);
    return;
  }

  await setStoredValue(key, JSON.stringify(value));
}

export type StoredLastOrg = {
  slug: string;
  /**
   * The organization's full name, cached so login can greet a returning user
   * with it immediately. Null when we've never seen one (a legacy record, or a
   * slug saved before any lookup answered).
   */
  name: string | null;
  /**
   * Whether anyone has signed in to it on this phone. An invite link
   * remembers its organization before that, and sign-in only welcomes back
   * someone who has.
   */
  signedIn: boolean;
};

export async function saveLastOrg(org: {
  slug: string | null;
  name?: string | null;
  signedIn?: boolean;
}): Promise<void> {
  const normalized = org.slug?.trim().toLowerCase() ?? null;
  if (!normalized) {
    await removeStoredValue(LAST_ORG_KEY);
    return;
  }

  const signedIn = org.signedIn ?? true;
  const name = org.name?.trim() || null;
  await saveJsonValue<StoredLastOrg>(LAST_ORG_KEY, { slug: normalized, name, signedIn });
  if (signedIn) {
    const remembered = await loadRememberedOrgs();
    await saveJsonValue<RememberedOrg[]>(
      REMEMBERED_ORGS_KEY,
      [
        {
          slug: normalized,
          name:
            (name ?? remembered.find((o) => o.slug === normalized)?.name ?? null)?.slice(0, 120) ??
            null,
        },
        ...remembered.filter((o) => o.slug !== normalized),
      ].slice(0, REMEMBERED_ORGS_LIMIT),
    );
  }
}

/** The organizations signed in to on this phone, newest first. */
export type RememberedOrg = { slug: string; name: string | null };

export const REMEMBERED_ORGS_LIMIT = 10;

const SLUG_PATTERN = /^[a-z0-9-]{1,63}$/;

export async function loadRememberedOrgs(): Promise<RememberedOrg[]> {
  const stored = await loadJsonValue<unknown>(REMEMBERED_ORGS_KEY);
  if (Array.isArray(stored)) {
    const seen = new Set<string>();
    const result: RememberedOrg[] = [];
    for (const item of stored) {
      const slug = (item as { slug?: unknown })?.slug;
      const name = (item as { name?: unknown })?.name;
      if (typeof slug !== "string" || !SLUG_PATTERN.test(slug) || seen.has(slug)) continue;
      seen.add(slug);
      result.push({ slug, name: typeof name === "string" && name.trim() ? name.trim() : null });
      if (result.length === REMEMBERED_ORGS_LIMIT) break;
    }
    return result;
  }
  // Phones from before the list remember one organization; it starts the list.
  const last = await loadLastOrg().catch(() => null);
  return last?.signedIn ? [{ slug: last.slug, name: last.name }] : [];
}

/** Drops an organization from the list, and from the one sign-in opens on. */
export async function forgetRememberedOrg(slug: string): Promise<RememberedOrg[]> {
  const remaining = (await loadRememberedOrgs()).filter((o) => o.slug !== slug);
  await saveJsonValue<RememberedOrg[]>(REMEMBERED_ORGS_KEY, remaining);
  if ((await loadLastOrg().catch(() => null))?.slug === slug) {
    await removeStoredValue(LAST_ORG_KEY);
  }
  return remaining;
}

export async function loadLastOrg(): Promise<StoredLastOrg | null> {
  const raw = await getStoredValue(LAST_ORG_KEY);
  if (!raw) return null;

  // Installs that last wrote this key before names were cached hold a bare
  // slug string. Read it rather than discarding the remembered organization.
  if (!raw.startsWith("{")) {
    return { slug: raw, name: null, signedIn: true };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredLastOrg>;
    if (!parsed.slug) {
      await removeStoredValue(LAST_ORG_KEY);
      return null;
    }
    return { slug: parsed.slug, name: parsed.name ?? null, signedIn: parsed.signedIn ?? true };
  } catch {
    await removeStoredValue(LAST_ORG_KEY);
    return null;
  }
}

/**
 * The first name an invite link gave, kept until someone signs in so the tour
 * can greet them by it. Nothing else of the invitee is stored.
 */
export async function saveInvitedFirstName(firstName: string | null | undefined): Promise<void> {
  const trimmed = firstName?.trim();
  if (!trimmed) {
    await removeStoredValue(INVITED_FIRST_NAME_KEY);
    return;
  }
  await setStoredValue(INVITED_FIRST_NAME_KEY, trimmed);
}

export async function loadInvitedFirstName(): Promise<string | null> {
  const stored = await getStoredValue(INVITED_FIRST_NAME_KEY);
  return stored?.trim() || null;
}

export async function clearInvitedFirstName(): Promise<void> {
  await removeStoredValue(INVITED_FIRST_NAME_KEY);
}

export async function saveStoredPushDevice(device: StoredPushDevice | null): Promise<void> {
  if (!device) {
    await removeStoredValue(PUSH_DEVICE_KEY);
    return;
  }
  // The token names this phone, so a new phone set up from a backup mustn't get it.
  await setStoredValue(PUSH_DEVICE_KEY, JSON.stringify(device), { deviceOnly: true });
}

export async function loadStoredPushDevice(): Promise<StoredPushDevice | null> {
  return loadJsonValue<StoredPushDevice>(PUSH_DEVICE_KEY);
}

/** The last push registration that landed: whose it was and when. */
export type StoredPushRegistration = {
  key: string;
  registeredAt: number;
};

export async function saveStoredPushRegistration(
  registration: StoredPushRegistration | null,
): Promise<void> {
  await saveJsonValue(PUSH_REGISTRATION_KEY, registration);
}

export async function loadStoredPushRegistration(): Promise<StoredPushRegistration | null> {
  return loadJsonValue<StoredPushRegistration>(PUSH_REGISTRATION_KEY);
}

/** Push turned off for this device in the app, while the OS still allows it. */
export async function loadPushOptedOut(): Promise<boolean> {
  return (await getStoredValue(PUSH_OPTED_OUT_KEY)) === "true";
}

export async function savePushOptedOut(optedOut: boolean): Promise<void> {
  if (!optedOut) {
    await removeStoredValue(PUSH_OPTED_OUT_KEY);
    return;
  }

  await setStoredValue(PUSH_OPTED_OUT_KEY, "true");
}

export async function loadHasSeenOnboarding(): Promise<boolean> {
  const raw = await getStoredValue(HAS_SEEN_ONBOARDING_KEY);
  return raw === "true";
}

export async function saveHasSeenOnboarding(seen: boolean): Promise<void> {
  if (!seen) {
    await removeStoredValue(HAS_SEEN_ONBOARDING_KEY);
    return;
  }

  await setStoredValue(HAS_SEEN_ONBOARDING_KEY, "true");
}

/**
 * How each person on this device answered the notifications step, by user
 * id: the step shows once per person per device, and the one re-ask after a
 * first request goes only to someone who chose Not now.
 */
export type NotificationsAskRecord = {
  answer: "allowed" | "denied" | "later";
  reasked?: boolean;
};

export async function loadNotificationsAsk(): Promise<Record<string, NotificationsAskRecord>> {
  return (await loadJsonValue<Record<string, NotificationsAskRecord>>(NOTIFICATIONS_ASK_KEY)) ?? {};
}

export async function saveNotificationsAsk(
  userId: string,
  record: NotificationsAskRecord,
): Promise<void> {
  const records = await loadNotificationsAsk();
  await saveJsonValue(NOTIFICATIONS_ASK_KEY, { ...records, [userId]: record });
}
