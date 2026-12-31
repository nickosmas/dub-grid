import { useEffect, useMemo, useRef } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useQuery } from "@tanstack/react-query";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { ContentUnavailable } from "../../../shared/components/ContentUnavailable";
import { getScreenBottomPadding } from "../../../shared/components/screen-layout";
import { getOrgStatus } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileText, type MobileColors } from "../../../shared/theme/tokens";

const NEUTRAL_TITLE = "You don't have access right now";
const NEUTRAL_BODY = "Try again later. If this keeps happening, let your manager know.";

function formatLockedMessage(message: string): string {
  return message.replace(/^Organization unavailable\.\s*/i, "").trim() || message;
}

function formatGraceDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

// Real detail beyond the canned message the bootstrap 403 carries — the
// org-status route is the one place that returns billing state even when
// the org is locked, so this is progressive enhancement on top of `message`,
// not a replacement for it (falls back silently if the fetch fails).
function getDetailLine(
  status: {
    state: string;
    trialGraceEndsAt: string | null;
  } | null,
): string | null {
  // A suspended organization's message already says to contact us.
  if (!status || status.state === "suspended") return null;

  if (status.state === "locked") {
    return "Billing needs attention before this organization can be used again.";
  }

  if (status.state === "trial_pending") {
    return "The trial starts the next time a Super Admin signs in.";
  }

  if (status.state === "trial_grace") {
    return "The trial has ended, and the organization is in its grace period.";
  }

  if (status.state === "trial_ending_soon") {
    return "The trial is ending soon.";
  }

  if (status.state === "payment_attention_required") {
    return "A payment needs attention. A Super Admin can update billing on the web.";
  }

  // The org looks fine now, so a billing fix may have just landed.
  return "This organization may be available again.";
}

const LOCKED_RECHECK_MS = 60_000;
const CLOSED_STATES: ReadonlySet<string> = new Set(["locked", "suspended", "trial_pending"]);

export function OrganizationLockedScreen({
  accessToken = null,
  message,
  isRetrying = false,
  onRetry,
  onSignOut,
}: {
  accessToken?: string | null;
  message: string;
  isRetrying?: boolean;
  onRetry: () => void;
  onSignOut: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const insets = useSafeAreaInsets();

  const onRetryRef = useRef(onRetry);
  onRetryRef.current = onRetry;

  const statusQuery = useQuery({
    queryKey: mobileQueryKeys.orgStatus(accessToken),
    queryFn: ({ signal }) => getOrgStatus(accessToken!, signal),
    enabled: Boolean(accessToken),
    retry: false,
    // Nothing is live while the organization is locked, so ask now and then.
    refetchInterval: LOCKED_RECHECK_MS,
  });
  const status = statusQuery.data ?? null;
  const reopened = status !== null && !CLOSED_STATES.has(status.state);
  useEffect(() => {
    if (reopened) onRetryRef.current();
  }, [reopened, statusQuery.dataUpdatedAt]);
  const isSuperAdmin = status?.orgRole === "super_admin";
  // Only a Super Admin can act on why the organization is closed, so nobody
  // else is told that it is: they see a neutral screen that names no cause.
  // The sign-in message is already written for the person's role, so when the
  // status can't be read it is the best thing to show.
  const body =
    isSuperAdmin || (statusQuery.isError && !status) ? formatLockedMessage(message) : NEUTRAL_BODY;
  const detailLine = isSuperAdmin ? getDetailLine(status) : null;
  const graceDate =
    isSuperAdmin && status?.state === "trial_grace"
      ? formatGraceDate(status.trialGraceEndsAt)
      : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: getScreenBottomPadding("stack", insets.bottom),
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <ContentUnavailable
          body={body}
          iconName={isSuperAdmin ? "organization" : "lock"}
          primaryAction={{ label: "Try again", loading: isRetrying, onPress: onRetry }}
          secondaryAction={{ label: "Sign out", onPress: onSignOut }}
          title={isSuperAdmin ? "Organization unavailable" : NEUTRAL_TITLE}
        >
          {detailLine ? <Text style={styles.detail}>{detailLine}</Text> : null}
          {graceDate ? <Text style={styles.detail}>Grace period ends {graceDate}.</Text> : null}
        </ContentUnavailable>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: mobileColors.background,
    },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingVertical: 32,
    },
    detail: {
      ...mobileText.body,
      color: mobileColors.textSubtle,
      textAlign: "center",
      maxWidth: 320,
    },
  });
