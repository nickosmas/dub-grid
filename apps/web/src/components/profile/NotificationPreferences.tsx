"use client";

import { useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import { toast } from "sonner";
import { Bell, Mail } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { UnsavedChangesBar } from "@/components/ui/UnsavedChangesBar";
import {
  fetchNotificationPreferences,
  saveNotificationPreferences,
} from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";
import { storedPreference } from "@/features/account/shared/preferences";

interface CategoryPrefs {
  in_app: boolean;
  email: boolean;
}

interface AllPrefs {
  [category: string]: CategoryPrefs;
}

const DEFAULT_PREFS: AllPrefs = {
  schedule: { in_app: true, email: false },
  shift_requests: { in_app: true, email: false },
  membership: { in_app: true, email: false },
  account: { in_app: true, email: false },
  billing: { in_app: true, email: true },
};

/** Security alerts cannot be turned off, so they are shown but never saved. */
const ALWAYS_ON_CATEGORY = "security";

const CATEGORY_LABELS: Record<string, string> = {
  schedule: "Schedule changes",
  shift_requests: "Shift requests",
  membership: "Membership and invitations",
  account: "Account and organization",
  billing: "Billing and payments",
  security: "Security alerts",
};

const CATEGORY_DESCRIPTIONS: Record<string, string> = {
  schedule: "Shift changes, published schedules, recurring updates",
  shift_requests: "New requests and answers",
  membership: "Invitations, role changes, and removal from organizations",
  account: "Changes to your details and your organization's settings",
  billing: "Subscription changes, payment failures, receipts",
  security: "Password, email, two-factor, and new sign-in alerts",
};

/**
 * Which preference categories a user can actually receive notifications for.
 * Billing events fan out to super_admins only (see
 * features/notifications/server/events.ts), so the billing row is hidden for
 * everyone else. A Gridmaster's own alerts are all security ones.
 */
export function notificationCategoriesForRole({
  isGridmaster,
  isSuperAdmin,
}: {
  isGridmaster: boolean;
  isSuperAdmin: boolean;
}): string[] {
  if (isGridmaster) return [ALWAYS_ON_CATEGORY];
  const categories = Object.keys(CATEGORY_LABELS);
  return isSuperAdmin ? categories : categories.filter((category) => category !== "billing");
}

const preferenceGridTemplate = "minmax(0, 1fr) 76px 76px";

const centeredChannelCellStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: "100%",
  minHeight: 20,
};

function NotificationPreferencesSkeleton({ rowCount }: { rowCount: number }) {
  return (
    <div
      aria-label="Loading notification preferences"
      role="status"
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
    >
      <div className="dg-skeleton dg-skeleton--text" style={{ width: "46%" }} />
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="dg-skeleton" style={{ height: 40, borderRadius: "var(--dg-radius-xs)" }} />
        {Array.from({ length: rowCount }, (_, index) => (
          <div
            key={index}
            style={{
              display: "grid",
              gridTemplateColumns: preferenceGridTemplate,
              gap: 8,
              alignItems: "center",
              minHeight: 56,
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="dg-skeleton dg-skeleton--text" style={{ width: "42%" }} />
              <div className="dg-skeleton dg-skeleton--text" style={{ width: "78%" }} />
            </div>
            <div className="dg-skeleton" style={{ width: 34, height: 20, borderRadius: 999 }} />
            <div className="dg-skeleton" style={{ width: 34, height: 20, borderRadius: 999 }} />
          </div>
        ))}
      </div>
      <div
        className="dg-skeleton"
        style={{ width: 132, height: 36, borderRadius: "var(--dg-radius-xs)" }}
      />
    </div>
  );
}

function normalizePrefs(nextPrefs: AllPrefs): AllPrefs {
  const merged = { ...DEFAULT_PREFS, ...nextPrefs };
  delete merged[ALWAYS_ON_CATEGORY];
  // No alert reads this one; it's kept only for choices the phone once stored.
  delete merged.system;
  return Object.fromEntries(
    Object.keys(merged)
      .sort()
      .map((category) => [
        category,
        {
          in_app:
            storedPreference(nextPrefs, category, "in_app") ??
            DEFAULT_PREFS[category]?.in_app ??
            true,
          email:
            storedPreference(nextPrefs, category, "email") ??
            DEFAULT_PREFS[category]?.email ??
            false,
        },
      ]),
  ) as AllPrefs;
}

/** The newest saved settings, with the edits made here on top of them. */
export function mergeLatestPrefs(edited: AllPrefs, saved: AllPrefs, latest: AllPrefs): AllPrefs {
  return Object.fromEntries(
    Object.entries(latest).map(([category, channels]) => {
      const keep = (channel: "in_app" | "email") => {
        const mine = edited[category]?.[channel];
        return mine !== undefined && mine !== saved[category]?.[channel] ? mine : channels[channel];
      };
      return [category, { in_app: keep("in_app"), email: keep("email") }];
    }),
  );
}

export function NotificationPreferences({
  visibleCategories,
  disabled = false,
}: { visibleCategories?: string[]; disabled?: boolean } = {}) {
  const { user, isLoading: authLoading } = useAuth();
  const [prefs, setPrefs] = useState<AllPrefs>(DEFAULT_PREFS);
  const [savedPrefs, setSavedPrefs] = useState<AllPrefs>(normalizePrefs(DEFAULT_PREFS));
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = queryKeys.account.notificationPrefs(user?.id ?? "");
  const query = useQuery({
    queryKey,
    queryFn: async () =>
      normalizePrefs(
        ((await fetchNotificationPreferences()).prefs as AllPrefs | undefined) ?? DEFAULT_PREFS,
      ),
    enabled: !authLoading && Boolean(user),
  });
  const latest = query.data;
  const [adopted, setAdopted] = useState<AllPrefs | null>(null);
  const loaded = !authLoading && (!user || query.isError || adopted !== null);
  const failed = query.isError && adopted === null;
  const normalizedPrefs = normalizePrefs(prefs);
  const hasChanges = JSON.stringify(normalizedPrefs) !== JSON.stringify(savedPrefs);

  // Saving sends every setting at once, so a change made on another device is
  // taken in here, around whatever is being edited, or a save would undo it.
  if (latest && latest !== adopted) {
    setAdopted(latest);
    setPrefs(adopted ? mergeLatestPrefs(prefs, savedPrefs, latest) : latest);
    setSavedPrefs(latest);
  }

  async function save(): Promise<boolean> {
    setSaving(true);
    try {
      if (!user) throw new Error("Not authenticated");
      await saveNotificationPreferences(normalizedPrefs);
      queryClient.setQueryData(queryKey, normalizedPrefs);
      setPrefs(normalizedPrefs);
      setSavedPrefs(normalizedPrefs);
      toast.success("Notification preferences saved.");
      return true;
    } catch {
      toast.error("Couldn't save your notification settings. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  function toggle(category: string, channel: "in_app" | "email") {
    setPrefs((prev) => ({
      ...prev,
      [category]: {
        ...prev[category],
        [channel]: !prev[category]?.[channel],
      },
    }));
  }

  function discard() {
    setPrefs(savedPrefs);
  }

  if (!loaded) {
    return (
      <NotificationPreferencesSkeleton
        rowCount={visibleCategories?.length ?? Object.keys(CATEGORY_LABELS).length}
      />
    );
  }

  // Saving sends every setting at once, so settings that never loaded can't be
  // edited: one save would put the rest back to the defaults.
  if (failed) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Couldn&apos;t load your notification settings. Check your connection, then try again.</p>
        <button
          type="button"
          className="dg-btn dg-btn-secondary"
          onClick={() => void query.refetch()}
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: preferenceGridTemplate,
          gap: 8,
          alignItems: "center",
          paddingBottom: 8,
          borderBottom: "1px solid var(--dg-color-border-light)",
        }}
      >
        <span
          style={{
            fontSize: "var(--dg-type-table-heading-size)",
            fontWeight: "var(--dg-type-table-heading-weight)",
            color: "var(--dg-type-table-heading-color)",
            letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
            lineHeight: "var(--dg-type-table-heading-line-height)",
          }}
        >
          Category
        </span>
        <span style={{ ...centeredChannelCellStyle, flexDirection: "column", gap: 3 }}>
          <Bell size={13} style={{ color: "var(--dg-color-text-muted)" }} />
          <span
            style={{
              fontSize: "var(--dg-type-table-heading-size)",
              fontWeight: "var(--dg-type-table-heading-weight)",
              color: "var(--dg-type-table-heading-color)",
              letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
              lineHeight: "var(--dg-type-table-heading-line-height)",
            }}
          >
            In-App
          </span>
        </span>
        <span style={{ ...centeredChannelCellStyle, flexDirection: "column", gap: 3 }}>
          <Mail size={13} style={{ color: "var(--dg-color-text-muted)" }} />
          <span
            style={{
              fontSize: "var(--dg-type-table-heading-size)",
              fontWeight: "var(--dg-type-table-heading-weight)",
              color: "var(--dg-type-table-heading-color)",
              letterSpacing: "var(--dg-type-table-heading-letter-spacing)",
              lineHeight: "var(--dg-type-table-heading-line-height)",
            }}
          >
            Email
          </span>
        </span>
      </div>

      {/* Category rows */}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {Object.entries(CATEGORY_LABELS)
          .filter(([category]) => !visibleCategories || visibleCategories.includes(category))
          .map(([category, label], index, filtered) => (
            <div
              key={category}
              style={{
                display: "grid",
                gridTemplateColumns: preferenceGridTemplate,
                gap: 8,
                alignItems: "center",
                padding: "12px 0",
                borderBottom:
                  index < filtered.length - 1 ? "1px solid var(--dg-color-border-light)" : "none",
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: "var(--dg-fs-body-sm)",
                    fontWeight: 500,
                    color: "var(--dg-color-text-primary)",
                  }}
                >
                  {label}
                </span>
                {CATEGORY_DESCRIPTIONS[category] && (
                  <span
                    style={{
                      display: "block",
                      fontSize: "var(--dg-fs-footnote)",
                      color: "var(--dg-color-text-muted)",
                      marginTop: 2,
                    }}
                  >
                    {CATEGORY_DESCRIPTIONS[category]}
                  </span>
                )}
              </div>
              {category === ALWAYS_ON_CATEGORY ? (
                <span
                  style={{
                    ...centeredChannelCellStyle,
                    gridColumn: "2 / 4",
                    fontSize: "var(--dg-fs-footnote)",
                    color: "var(--dg-color-text-muted)",
                  }}
                >
                  Always on
                </span>
              ) : (
                <>
                  <div style={centeredChannelCellStyle}>
                    <Switch
                      checked={prefs[category]?.in_app ?? true}
                      onChange={() => toggle(category, "in_app")}
                      disabled={disabled}
                      ariaLabel={`${label} in-app notifications`}
                    />
                  </div>
                  <div style={centeredChannelCellStyle}>
                    <Switch
                      checked={prefs[category]?.email ?? false}
                      onChange={() => toggle(category, "email")}
                      disabled={disabled}
                      ariaLabel={`${label} email notifications`}
                    />
                  </div>
                </>
              )}
            </div>
          ))}
      </div>

      <UnsavedChangesBar
        dirty={hasChanges}
        saving={saving}
        onDiscard={discard}
        onSave={() => void save()}
        leaveSave={save}
      />
    </div>
  );
}
