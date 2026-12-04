import { router, Stack, useIsFocused, useLocalSearchParams } from "expo-router";
import { PROFILE_PICK_PARAM } from "../../../shared/layout/useReturnToSplit";
import { useFoldEntering } from "../../../shared/layout/FoldFade";
import { PUSHED_BY_FOLD_PARAM, shouldPushPickOnClose } from "../../../shared/layout/fold-rule";
import { SplitView, useSplitLayout } from "../../../shared/layout/SplitView";
import { DISCARD_CONFIRM } from "../../../shared/navigation/EditBarActions";
import { PaneBarTitle } from "../../../shared/layout/paneHeader";
import {
  isProfileSplitSection,
  ProfileSplitPane,
  type ProfileSplitSection,
} from "../components/ProfileSplitPane";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import { getOrgRoleLabel, ADMINISTRATIVE_TEAM_LABELS } from "@dubgrid/domain";
import {
  Alert,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { Text } from "../../../shared/components/Text";
import Animated, { FadeIn } from "react-native-reanimated";
import { AnimatedDubGridLogo } from "../../../shared/components/AnimatedDubGridLogo";
import { AppText } from "../../../shared/components/AppText";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { EmptyStateCard } from "../../../shared/components/EmptyStateCard";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Screen } from "../../../shared/components/Screen";
import { SelectionCheck } from "../../../shared/components/SelectionCheck";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { StatusBanner } from "../../../shared/components/StatusBanner";
import { useManualRefresh } from "../../../shared/hooks/useManualRefresh";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { EDIT_SYMBOL, HeaderTextBarAction } from "../../../shared/navigation/HeaderTextAction";
import {
  getProfile,
  getProfileChangeRequests,
  updateProfileChangeRequest,
} from "../../../shared/lib/api";
import {
  disablePushForCurrentDevice,
  handleExpiredMobileSession,
  revokeCurrentMobileSession,
} from "../../../shared/lib/auth-reset";
import { pushClientFriendlyErrorToast } from "../../../shared/lib/errors";
import { useMobileContentState } from "../../../shared/hooks/useMobileContentState";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { getMobileAuthIdentity } from "../../../shared/lib/access-token";
import { saveLastOrg } from "../../../shared/lib/session";
import { getSupabaseClient } from "../../../shared/lib/supabase";
import { replaceAuthSession } from "../../../shared/providers/AuthSessionProvider";
import {
  mobileMotion,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  mobileTypography,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useMotionPreference } from "../../../shared/motion/useMotionPreference";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useMobileColors, useThemeMode } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import { queryClient } from "../../../shared/lib/query-client";
import { clearQueryCache } from "../../../shared/lib/query-persistence";
import { createBootstrapQueryOptions, useBootstrap } from "../../auth/hooks/useBootstrap";
import { prefetchHomeQueries } from "../../auth/lib/prefetch-home";
import { getAvatarTone } from "../../../shared/lib/avatar-tone";
import { getDepartmentNames, getScheduledDepartmentNames } from "../../../shared/lib/departments";
import {
  getProfileInitials,
  ProfileHero,
  ProfileIcon,
  ProfileInfoRow,
  ProfileList,
  ProfileNavRow,
  ProfileSection,
  formatProfileValue,
} from "../components/ProfilePrimitives";
import { PendingRequestsCard } from "../components/PendingRequestsCard";
import { AppearanceSheet, getThemePreferenceLabel } from "../components/AppearanceSheet";
import { ProfileSkeleton } from "../components/ProfileSkeleton";

type OrganizationSwitchClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => Promise<{ error: { message: string } | null }>;
};
type OrganizationMembershipOption = {
  id: string;
  slug: string | null;
  name?: string | null;
  isCurrent: boolean;
};
type ProfileConfirmation =
  | { kind: "logout"; force?: boolean }
  | { kind: "switch-org"; force?: undefined; membership: OrganizationMembershipOption };

/** How far the selected organization row is lifted off the group's edges. */
const ORG_OPTION_INSET = 6;

function formatDate(value: string | null): string {
  if (!value) {
    return "Not available";
  }

  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ProfileScreen() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { preference, resolvedTheme } = useThemeMode();
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const handoff = useModalHandoff();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isSwitchModalVisible, setIsSwitchModalVisible] = useState(false);
  const [switchingOrg, setSwitchingOrg] = useState<OrganizationMembershipOption | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<ProfileConfirmation | null>(null);
  const [isAppearanceSheetVisible, setIsAppearanceSheetVisible] = useState(false);
  const [isCompactTitleVisible, setIsCompactTitleVisible] = useState(false);
  // Open on the iPhone Duo, the settings sit beside the one chosen, Profile
  // details until another is picked. Folding closed with a pick pushes its
  // page; the default gives way to the list.
  const split = useSplitLayout();
  const foldEntering = useFoldEntering(split !== null);
  const [pickedSection, setPickedSection] = useState<ProfileSplitSection | null>(null);
  // A setting's page reached from elsewhere on the open Duo comes back here
  // with it picked (see `useReturnToSplit`).
  const routeParams = useLocalSearchParams<{ [PROFILE_PICK_PARAM]?: string }>();
  const routePick = routeParams[PROFILE_PICK_PARAM];
  useEffect(() => {
    if (!routePick || !isProfileSplitSection(routePick)) return;
    setPickedSection(routePick);
    router.setParams({ [PROFILE_PICK_PARAM]: undefined });
  }, [routePick]);
  const isFocused = useIsFocused();
  const wasSplitRef = useRef(split !== null);
  useEffect(() => {
    const wasSplit = wasSplitRef.current;
    wasSplitRef.current = split !== null;
    if (!isFocused) return;
    if (shouldPushPickOnClose({ wasSplit, isSplit: split !== null, pickedId: pickedSection })) {
      router.push({
        pathname: `/(tabs)/profile/${pickedSection as ProfileSplitSection}`,
        params: { [PUSHED_BY_FOLD_PARAM]: "1" },
      });
    }
  }, [split, isFocused, pickedSection]);
  const shownSection: ProfileSplitSection = pickedSection ?? "work";
  // Swapping the setting beside the list isn't navigation, so the editor's
  // own discard guard can't catch it: ask here before dropping its edits.
  const detailUnsavedRef = useRef(false);
  // While it has edits, the editor beside the list puts its own save and
  // discard in the bar, so the pen steps aside for them.
  const [detailEditing, setDetailEditing] = useState(false);
  const handleDetailUnsavedChange = useCallback((unsaved: boolean) => {
    detailUnsavedRef.current = unsaved;
    setDetailEditing(unsaved);
  }, []);
  const openSection = (section: ProfileSplitSection) => {
    if (split) {
      if (!detailUnsavedRef.current || section === shownSection) {
        setPickedSection(section);
        return;
      }
      Alert.alert(DISCARD_CONFIRM.title, undefined, [
        { text: DISCARD_CONFIRM.keepLabel, style: "cancel" },
        {
          text: DISCARD_CONFIRM.label,
          style: "destructive",
          onPress: () => {
            detailUnsavedRef.current = false;
            setDetailEditing(false);
            setPickedSection(section);
          },
        },
      ]);
      return;
    }
    router.push(`/(tabs)/profile/${section}`);
  };
  const sectionRowState = (section: ProfileSplitSection) =>
    split ? shownSection === section : undefined;
  const switchInFlightRef = useRef(false);
  const profileQuery = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const changeRequestsQuery = useQuery({
    queryKey: mobileQueryKeys.profileChangeRequests(accessToken),
    queryFn: ({ signal }) => getProfileChangeRequests(accessToken!, signal),
    enabled: Boolean(accessToken),
  });
  const bootstrapQuery = useBootstrap(accessToken);
  const manualRefresh = useManualRefresh(() =>
    Promise.all([profileQuery.refetch(), changeRequestsQuery.refetch(), bootstrapQuery.refetch()]),
  );
  const pendingChangeRequests: MobileProfileChangeRequest[] =
    changeRequestsQuery.data?.requests.filter((request) => request.status === "pending") ?? [];
  const cancelChangeRequestMutation = useMutation({
    mutationFn: (request: MobileProfileChangeRequest) =>
      updateProfileChangeRequest(accessToken!, request.id, { action: "cancel" }),
    onSuccess: async (_data, request) => {
      pushToast({
        tone: "success",
        message:
          request.type === "account_deletion"
            ? "Account deletion request canceled."
            : "Name change request canceled.",
      });
      await Promise.all([changeRequestsQuery.refetch(), profileQuery.refetch()]);
    },
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        fallbackMessage: "We couldn't cancel that request right now.",
        title: "Couldn't cancel request",
      });
    },
  });
  const profile = profileQuery.data ?? null;
  const contentState = useMobileContentState({
    // Bootstrap sits in all three halves now that the management section reads
    // department names from it. Gating on the profile alone would paint that
    // section with its departments still unresolved, and leaving bootstrap out
    // of `hasData` while naming it in `isLoading` would land the screen on the
    // "Profile unavailable" card the moment bootstrap outlives the profile.
    hasData: Boolean(profile) && bootstrapQuery.data !== undefined,
    isLoading: profileQuery.isLoading || bootstrapQuery.isLoading,
    error: profileQuery.error ?? bootstrapQuery.error,
  });
  const displayName =
    [profile?.user.firstName, profile?.user.lastName].filter(Boolean).join(" ").trim() ||
    profile?.user.email ||
    "App user";
  const memberships = bootstrapQuery.data?.memberships ?? [];
  const canSwitchOrganizations = memberships.length > 1;
  // Their stored color in this organization, as on People and the web header;
  // the account id seeds one when they have no staff profile.
  const avatarSeed = profile?.user.id ?? "";
  const avatarTone = avatarSeed
    ? getAvatarTone(avatarSeed, resolvedTheme === "dark", profile?.linkedEmployee?.avatarColor)
    : null;
  const departmentLabel = profile?.currentOrg.labels.department ?? "Departments";
  // A management user is someone whose membership carries departments — an org
  // role doesn't make one, and plenty of admins manage nothing.
  const managementDepartmentNames = getDepartmentNames(
    profile?.managementDepartmentIds ?? [],
    bootstrapQuery.data?.departments,
  );
  const scheduledDepartmentNames = getScheduledDepartmentNames(
    profile?.linkedEmployee?.focusAreaIds ?? [],
    bootstrapQuery.data?.focusAreas ?? profile?.focusAreas,
    bootstrapQuery.data?.departments,
  );

  async function handleLogout() {
    setIsSigningOut(true);

    try {
      // Both read the same live token and neither depends on the other.
      await Promise.all([disablePushForCurrentDevice(), revokeCurrentMobileSession()]);

      const { error } = await getSupabaseClient().auth.signOut({
        scope: "local",
      });
      if (error) {
        pushClientFriendlyErrorToast(pushToast, {
          error,
          title: "Couldn't sign out",
          fallbackMessage: "We couldn't sign you out right now. Try again in a moment.",
        });
        return;
      }

      await handleExpiredMobileSession({ skipSignOut: true });
    } catch (error) {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't sign out",
        fallbackMessage: "We couldn't sign you out right now. Try again in a moment.",
      });
    } finally {
      setIsSigningOut(false);
    }
  }

  async function handleSwitchOrganization(input: OrganizationMembershipOption) {
    if (input.isCurrent || switchInFlightRef.current) {
      return;
    }

    switchInFlightRef.current = true;
    // The whole membership, not just its id: the overlay below names the org
    // being switched to, and `memberships` is about to be thrown away with the
    // rest of the previous org's cached data.
    setSwitchingOrg(input);

    let serverOrganizationChanged = false;

    const failClosedAfterServerSwitch = async (error: unknown) => {
      // The RPC already changed the server-side active organization, so the
      // previous token and cache can no longer be offered as an interactive
      // recovery state. Tear them down immediately and return to sign-in.
      await queryClient.cancelQueries().catch(() => undefined);
      clearQueryCache();
      pushClientFriendlyErrorToast(pushToast, {
        error,
        fallbackMessage: "Sign in again to finish switching organizations.",
        title: "Couldn't switch organizations",
      });
      await handleExpiredMobileSession();
    };

    try {
      const supabase = getSupabaseClient();
      const organizationClient = supabase as unknown as OrganizationSwitchClient;
      const switchResult = await organizationClient.rpc("switch_org", {
        target_org_id: input.id,
      });

      if (switchResult.error) {
        pushClientFriendlyErrorToast(pushToast, {
          error: switchResult.error,
          fallbackMessage: "We couldn't switch organizations right now.",
          title: "Couldn't switch organization",
        });
        return;
      }
      serverOrganizationChanged = true;

      const refreshResult = await supabase.auth.refreshSession();
      if (refreshResult.error || !refreshResult.data.session) {
        await failClosedAfterServerSwitch(
          refreshResult.error ?? new Error("The refreshed session was unavailable."),
        );
        return;
      }

      const refreshedIdentity = getMobileAuthIdentity(refreshResult.data.session.access_token);
      if (refreshedIdentity.kind !== "authenticated" || refreshedIdentity.orgId !== input.id) {
        await failClosedAfterServerSwitch(
          new Error("The refreshed session did not match the selected organization."),
        );
        return;
      }

      // Drop the previous org's data outright rather than marking it stale —
      // `invalidateQueries` keeps rendering the old rows until each refetch
      // lands, which flashes another tenant's people and schedule. Web resets
      // just as hard (clear + hard navigation) for the same reason. Resetting
      // to Home also re-derives tab visibility from the new bootstrap instead
      // of leaving the old org's tabs on screen.
      //
      // This runs the instant the session moves, before anything that can fail.
      // `saveLastOrg` used to sit above it, so a rejected SecureStore write
      // threw past BOTH the reset and the navigation, leaving the new org's
      // token pointed at the previous org's fully populated cache — the exact
      // state the reset exists to prevent.
      // `replace` only rewrites the active navigator, so a person or shift
      // detail route pushed under the old org survives in its own tab's
      // history. That is deliberate rather than overlooked: every mobile read
      // is scoped server-side to the token's org (`auth.currentOrg.id`), and
      // every authenticated query key carries the stable user-and-org identity,
      // so such a route refetches under the new session and 404s. It fails
      // closed and cannot render the previous organization's row.
      // Commit the exact refreshed session ourselves instead of waiting for a
      // later auth-state event. The provider clears/cancels the old identity's
      // queries synchronously at this boundary, and only then can Home mount.
      if (!replaceAuthSession(refreshResult.data.session)) {
        await failClosedAfterServerSwitch(new Error("The authenticated session is unavailable."));
        return;
      }
      router.replace("/(tabs)/home");
      // Home's data starts now rather than after the new bootstrap renders;
      // a warm-up that fails leaves Home to load on its own.
      const switchedToken = refreshResult.data.session.access_token;
      void Promise.resolve()
        .then(() => queryClient.fetchQuery(createBootstrapQueryOptions(switchedToken)))
        .then((bootstrap) => prefetchHomeQueries(switchedToken, bootstrap))
        .catch(() => undefined);

      // Last, and deliberately not awaited into the critical path: remembering
      // the org for the next launch is a convenience, and it must never be able
      // to hold up (or cancel) the teardown above. It still needs its own
      // catch — `setStoredValue` does not swallow SecureStore failures, and an
      // unhandled rejection is a red box in dev over a write nobody is waiting
      // on. Worst case the next launch offers the previous org's slug.
      saveLastOrg({ slug: input.slug, name: input.name }).catch(() => {});
    } catch (error) {
      if (serverOrganizationChanged) {
        await failClosedAfterServerSwitch(error);
      } else {
        pushClientFriendlyErrorToast(pushToast, {
          error,
          fallbackMessage: "We couldn't switch organizations right now.",
          title: "Couldn't switch organization",
        });
      }
    } finally {
      // Cleared on success too, in the same commit as the navigation away: a
      // latched overlay would still be up if the user came back to this tab.
      setSwitchingOrg(null);
      switchInFlightRef.current = false;
    }
  }

  function confirmProfileAction(): Promise<void> | undefined {
    const action = pendingConfirmation;
    setPendingConfirmation(null);
    if (!action) return;

    if (action.kind === "switch-org") {
      // The picker already left before this confirmation was presented. Let
      // the confirmation finish leaving before the refreshSession() cascade
      // starts so no previous-organization surface remains mounted over it.
      handoff(() => {
        void handleSwitchOrganization(action.membership);
      });
      return;
    }

    return handleLogout();
  }

  const isSwitchConfirmation = pendingConfirmation?.kind === "switch-org";
  const confirmationTitle = isSwitchConfirmation
    ? pendingConfirmation.membership.name
      ? `Switch to ${pendingConfirmation.membership.name}?`
      : "Switch organization?"
    : pendingConfirmation?.force
      ? "Force sign out?"
      : "Sign out?";
  const confirmationBody =
    !isSwitchConfirmation && pendingConfirmation?.force
      ? "The app won't wait for your data to sync."
      : undefined;
  const confirmationLabel = isSwitchConfirmation ? "Switch" : "Sign out";

  function handleProfileScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    // Keep the hero as the identity at rest. Once it begins to pass under the
    // native bar, UIKit's scroll-edge effect takes over and the compact title
    // gives the page a stable identity. A small threshold prevents the title
    // flickering during the scroll view's elastic resting bounce.
    const nextVisible = event.nativeEvent.contentOffset.y > 12;
    setIsCompactTitleVisible((visible) => (visible === nextVisible ? visible : nextVisible));
  }

  const page = (
    <Screen
      bottomPaddingMode="tabbed"
      onScroll={handleProfileScroll}
      refreshing={manualRefresh.isRefreshing}
      onRefresh={manualRefresh.refresh}
      // A skeleton is a placeholder, not content: it must not scroll, and there
      // is nothing to pull-to-refresh while the thing is already loading.
      // Everything else scrolls — `Screen`'s `flexGrow: 1` gives a `fillScreen`
      // state real space to centre in without leaving scroll mode.
      scrollEnabled={contentState.kind !== "loading"}
      scrollEventThrottle={16}
      // Passed only while a switch is in flight: `renderOverlay` costs the
      // screen its native scroll root, which is what drives the iOS large
      // title, so this screen must not hold one open the rest of the time.
      renderOverlay={
        switchingOrg
          ? () => <OrganizationSwitchOverlay name={switchingOrg.name ?? "your organization"} />
          : undefined
      }
    >
      {contentState.kind === "loading" ? (
        // Nothing at all for a blip: a skeleton that appears and vanishes
        // inside a few frames reads as a glitch, not as loading.
        contentState.showSkeleton ? (
          <ProfileSkeleton
            heroAlign="center"
            heroSubtitle
            metaItems={0}
            // Organization (name, subdomain), Departments, then the Settings
            // list of navigation rows; the buttons at the foot have no frame
            // to draw.
            sections={[{ rows: 2 }, { rows: 1 }, { rows: 5, rowVariant: "nav" }]}
          />
        ) : null
      ) : contentState.kind === "error" ? (
        <>
          <StatusBanner
            actionLabel="Try again"
            body={contentState.message}
            cause={contentState.reason}
            fillScreen
            title="Couldn't load profile"
            variant="centered"
            onAction={() => {
              void profileQuery.refetch();
            }}
          />
          {accessToken ? (
            <Button
              label="Force sign out"
              loading={isSigningOut}
              onPress={() => {
                setPendingConfirmation({ kind: "logout", force: true });
              }}
              tone="neutral"
            />
          ) : null}
        </>
      ) : contentState.kind === "empty" || !profile ? (
        <EmptyStateCard
          actionLabel="Try again"
          body="Check your connection."
          fillScreen
          onAction={() => {
            void profileQuery.refetch();
          }}
          scene="profile-unavailable"
          title="Couldn't load your profile"
        />
      ) : (
        <>
          {/* The native inline header is deliberately the person, not the tab.
              It stays compact and gets UIKit's scroll-edge blur from the route
              while this hero scrolls beneath it. */}
          {split ? (
            <PaneBarTitle title={isCompactTitleVisible ? displayName : ""} large={false} />
          ) : null}
          <Stack.Screen
            options={{
              // Keep a real native title so UIKit never falls back to the tab
              // label or renders an empty-title placeholder. Its colour alone
              // changes when the hero passes beneath the scroll-edge bar.
              // Split, the list pane's own bar takes the name instead.
              title: split ? "" : displayName,
              headerTitleStyle: {
                color: isCompactTitleVisible ? mobileColors.textPrimary : "transparent",
                fontFamily: mobileTypography.fontFamily.bold,
              },
            }}
          />
          {/* The same bar action the person page has. It opens "Profile
              details", which is this profile's editor; the Settings row of
              that name below stays as the list's way in. */}
          {split && detailEditing ? null : (
            <HeaderTextBarAction
              action={{
                label: "Edit",
                symbol: EDIT_SYMBOL,
                accessibilityHint: "Opens your profile details",
                // Split, Profile details shows beside the list instead.
                onPress: () => openSection("work"),
              }}
            />
          )}
          {/* Centered, the same way both person pages are: this page's subject is
              a person, and a left-aligned 64pt avatar reads as a settings row
              rather than as the heading it is. */}
          <ProfileHero
            align="center"
            avatarStyle={
              avatarTone
                ? {
                    backgroundColor: avatarTone.backgroundColor,
                    borderColor: avatarTone.borderColor,
                    borderWidth: 1,
                  }
                : undefined
            }
            avatarTextStyle={avatarTone ? { color: avatarTone.textColor } : undefined}
            initials={getProfileInitials(displayName)}
            orgRole={profile.effectiveRole}
            title={displayName}
            subtitle={profile.user.email || "No email on file"}
            style={{ paddingBottom: 16 }}
          >
            {/* One quiet line, where a three-cell grid used to sit. The
                organization moved down to the section named after it and the
                phone number lives on "Profile details", so the grid was mostly
                restating things the page says better further down — and a
                stat strip is the wrong weight for a heading anyway. */}
            {profile.joinedAt ? (
              <AppText align="center" tone="subtle" variant="meta">
                {`Joined ${formatDate(profile.joinedAt)}`}
              </AppText>
            ) : null}
          </ProfileHero>

          <PendingRequestsCard
            requests={pendingChangeRequests}
            cancellingId={
              cancelChangeRequestMutation.isPending
                ? (cancelChangeRequestMutation.variables?.id ?? null)
                : null
            }
            onCancel={(request) =>
              new Promise<void>((resolve) => {
                cancelChangeRequestMutation.mutate(request, { onSettled: () => resolve() });
              })
            }
          />

          {/* Where you are, and nothing more: the staff status and focus areas
              that used to sit here are the "Profile details" page's own "Staff
              profile" section. The hub says where you are; the detail pages
              hold the detail. The name is a row again now that the hero's meta
              grid is gone — "Switch organization" below carries it too, but
              only for the people who have somewhere to switch to. */}
          <ProfileSection title="Organization">
            <ProfileList>
              <ProfileInfoRow
                iconName="business-outline"
                label="Name"
                value={profile.currentOrg.name}
              />
              <ProfileInfoRow
                iconName="compass-outline"
                isLast
                label="Domain"
                value={formatProfileValue(profile.currentOrg.slug)}
              />
            </ProfileList>
          </ProfileSection>

          {/* Where you sit in the org, which is the hub's own subject — the
              staff detail it used to be tangled with stays on "Profile
              details". Both kinds get a row: where you are scheduled and what
              you manage are different facts, and plenty of people have one
              without the other. Split, "Profile details" beside it shows
              them already. */}
          {!split &&
          (scheduledDepartmentNames.length > 0 || managementDepartmentNames.length > 0) ? (
            <ProfileSection title="Departments">
              <ProfileList>
                {scheduledDepartmentNames.length > 0 ? (
                  <ProfileInfoRow
                    iconName="business-outline"
                    isLast={managementDepartmentNames.length === 0}
                    label={departmentLabel}
                    value={scheduledDepartmentNames.join(", ")}
                  />
                ) : null}
                {managementDepartmentNames.length > 0 ? (
                  <ProfileInfoRow
                    iconName="briefcase-outline"
                    isLast
                    label={ADMINISTRATIVE_TEAM_LABELS.plural}
                    value={managementDepartmentNames.join(", ")}
                  />
                ) : null}
              </ProfileList>
            </ProfileSection>
          ) : null}

          {/* "Settings", not "Details": the first row in this list is itself
              called "Profile details", so that heading read as a section about
              one of its own rows. */}
          <ProfileSection title="Settings">
            <ProfileList>
              <ProfileNavRow
                iconName="id-card-outline"
                label="Profile details"
                selected={sectionRowState("work")}
                onPress={() => openSection("work")}
              />
              <ProfileNavRow
                iconName="lock-closed-outline"
                label="Security & sessions"
                selected={sectionRowState("security")}
                onPress={() => openSection("security")}
              />
              <ProfileNavRow
                iconName="notifications-outline"
                label="Notifications"
                selected={sectionRowState("notifications")}
                onPress={() => openSection("notifications")}
              />
              <ProfileNavRow
                iconName="calendar-outline"
                label="Calendar subscription"
                selected={sectionRowState("calendar")}
                onPress={() => openSection("calendar")}
              />
              <ProfileNavRow
                iconName="shield-outline"
                label="Privacy & data"
                selected={sectionRowState("privacy")}
                onPress={() => openSection("privacy")}
              />
              <ProfileNavRow
                iconName="color-palette-outline"
                isLast
                label="Appearance"
                value={getThemePreferenceLabel(preference)}
                onPress={() => setIsAppearanceSheetVisible(true)}
              />
            </ProfileList>
          </ProfileSection>

          {/* The two actions that leave this organization, at the very foot
              and untitled: each button names itself. Stacked full width
              rather than paired in one row, since "Switch organization" does
              not fit half a phone without truncating, and set apart from the
              settings list above by more than the shared section gap so the
              destructive one does not read as that list's last row. Switch
              first, Sign Out last and in the danger fill: the one that ends
              the session ends the page, and looks like what it does. */}
          <ProfileSection style={styles.footerActions}>
            <View style={styles.footerActionStack}>
              {canSwitchOrganizations ? (
                <Button
                  label="Switch organization"
                  onPress={() => setIsSwitchModalVisible(true)}
                  tone="neutral"
                />
              ) : null}
              <Button
                label="Sign out"
                loading={isSigningOut}
                onPress={() => {
                  setPendingConfirmation({ kind: "logout" });
                }}
                tone="danger"
              />
            </View>
          </ProfileSection>

          <BottomSheetModal
            expandable
            header={<SheetHeader title="Switch organization" />}
            scrollable
            visible={isSwitchModalVisible}
            onDismiss={() => setIsSwitchModalVisible(false)}
          >
            <ProfileList>
              {memberships.map((membership, index) => (
                <OrganizationOptionRow
                  key={membership.id}
                  membership={membership}
                  // No rule against the selected row on either side: it lifts
                  // off the group as its own card, and a hairline running into
                  // its rounded edge would undo exactly that.
                  showDivider={
                    index < memberships.length - 1 &&
                    (IS_NATIVE_LIST ||
                      (!membership.isCurrent && !memberships[index + 1]?.isCurrent))
                  }
                  onPress={() => {
                    // UIKit will not present the confirmation over an existing
                    // native sheet. Close the picker first, then present the
                    // confirmation after its dismissal animation finishes.
                    setIsSwitchModalVisible(false);
                    handoff(() => setPendingConfirmation({ kind: "switch-org", membership }));
                  }}
                />
              ))}
            </ProfileList>
          </BottomSheetModal>
        </>
      )}
      <ConfirmationModal
        body={confirmationBody}
        confirmLabel={confirmationLabel}
        confirmTone={isSwitchConfirmation ? "primary" : "danger"}
        loading={isSigningOut}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={confirmProfileAction}
        title={confirmationTitle}
        visible={pendingConfirmation != null}
      />
      <AppearanceSheet
        visible={isAppearanceSheetVisible}
        onDismiss={() => setIsAppearanceSheetVisible(false)}
      />
    </Screen>
  );

  if (!split) return page;

  return (
    <SplitView
      detailBar
      entering={foldEntering}
      layout={split}
      listLargeTitle={false}
      listTitle=""
      list={page}
      detail={
        <ProfileSplitPane onUnsavedChange={handleDetailUnsavedChange} section={shownSection} />
      }
    />
  );
}

/**
 * The switch itself is two network round trips (the RPC, then the session
 * refresh) with a cache wipe and a tab reset behind them, and the picker that
 * raised it is already closed by the time any of that starts — see
 * `confirmProfileAction`. Without this the screen simply sat there showing the
 * org being left, then jumped to Home.
 *
 * Opaque and touch-blocking on purpose: everything underneath still belongs to
 * the previous organization, so it must neither show through nor be pressable
 * while the session it was fetched under is being replaced.
 */
function OrganizationSwitchOverlay({ name }: { name: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { d } = useMotionPreference();

  return (
    <Animated.View
      accessibilityLabel={`Switching to ${name}`}
      accessible
      entering={FadeIn.duration(d(mobileMotion.duration.fast))}
      style={styles.switchOverlay}
    >
      <AnimatedDubGridLogo animation="climb" surfaceColor={mobileColors.background} />
      <AppText align="center" variant="cardTitle">{`Switching to ${name}`}</AppText>
    </Animated.View>
  );
}

function OrganizationOptionRow({
  membership,
  showDivider,
  onPress,
}: {
  membership: {
    id: string;
    slug: string | null;
    isCurrent: boolean;
    name?: string;
    orgRole?: string | null;
  };
  showDivider: boolean;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const name = membership.name ?? "Organization";
  // Your access there, in the role label the rest of the app uses; the
  // organization's address adds nothing to choosing it (owner, 2026-11-01).
  const meta = getOrgRoleLabel(membership.orgRole);

  const body = (
    <>
      {/* A native list names each organization alone, as a system picker
          does (owner, 2026-11-01); the drawn list keeps its building tile. */}
      {IS_NATIVE_LIST ? null : (
        <ProfileIcon name="business-outline" tone={membership.isCurrent ? "brand" : undefined} />
      )}
      <View style={styles.orgOptionCopy}>
        <Text
          numberOfLines={1}
          style={[styles.orgOptionName, membership.isCurrent && styles.orgOptionNameCurrent]}
        >
          {name}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={styles.orgOptionMeta}>
            {meta}
          </Text>
        ) : null}
      </View>
      {/* The row's own accessibilityLabel already says "current organization",
          so the mark is decorative here. */}
      {membership.isCurrent ? <SelectionCheck selected={membership.isCurrent} /> : null}
    </>
  );

  // The current organization is a status, not an option: rendering it as a
  // disabled row would fade the one row that should read strongest, and
  // rendering it pressable would fire a selection haptic for a press that
  // can't do anything.
  if (membership.isCurrent) {
    return (
      <View
        style={[
          styles.orgOptionSlot,
          IS_NATIVE_LIST && styles.orgOptionSlotNative,
          IS_NATIVE_LIST && showDivider && styles.orgOptionDivider,
        ]}
      >
        <View
          accessibilityLabel={`${name}, current organization`}
          style={[
            styles.orgOptionRow,
            IS_NATIVE_LIST ? styles.orgOptionNative : styles.orgOptionCurrent,
          ]}
        >
          {body}
        </View>
      </View>
    );
  }

  // Two boxes on purpose. The outer slot is full-bleed and owns the divider, so
  // the list keeps its flush grouped look. The inner box is the inset, rounded,
  // `overflow: hidden` surface — which is what gives the press highlight and the
  // Android ripple the same rounded shape the selected row has, instead of a
  // square band spanning the whole group.
  return (
    <View
      style={[
        styles.orgOptionSlot,
        IS_NATIVE_LIST && styles.orgOptionSlotNative,
        showDivider && styles.orgOptionDivider,
      ]}
    >
      <PressableRow
        accessibilityLabel={name}
        style={[styles.orgOptionRow, IS_NATIVE_LIST && styles.orgOptionNative]}
        onPress={onPress}
      >
        {body}
      </PressableRow>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    /**
     * The full-bleed box a row occupies. Carries the divider and nothing else,
     * so the list reads as one flush group.
     */
    orgOptionSlot: {},
    /**
     * The row's own surface, inset inside its slot and fully rounded. Every row
     * has this shape; on an unselected row it is simply transparent until
     * something paints it, which is what makes the press highlight and the
     * Android ripple round rather than a square band across the group.
     *
     * `overflow: hidden` is what clips the ripple to the radius on Android —
     * without it the ripple ignores `borderRadius` entirely.
     */
    orgOptionRow: {
      alignItems: "center",
      borderRadius: mobileRadii.control,
      flexDirection: "row",
      gap: 12,
      margin: ORG_OPTION_INSET,
      minHeight: 70,
      overflow: "hidden",
      // The inset is taken back out of the horizontal padding so the icon and
      // the text stay on the same vertical lines the flush rows used, rather
      // than being shunted inward by the margin.
      paddingHorizontal: 16 - ORG_OPTION_INSET,
      paddingVertical: 12,
    },
    // A native list's row spans the group; the current one carries only its mark.
    // The row starts at the text, so its separator does too, as a grouped
    // list's does.
    orgOptionNative: {
      borderRadius: 0,
      margin: 0,
      paddingLeft: 0,
      paddingRight: mobileSpace.lg,
    },
    orgOptionSlotNative: {
      marginLeft: mobileSpace.lg,
    },
    orgOptionCurrent: {
      // A control fill, not `surfaceSecondary`: these rows sit on `surface`
      // inside the sheet, where that token is all but invisible — the selected
      // row was carrying its selection almost entirely in the word "Selected".
      // Paired with the shared inset shape above, this is the one row that
      // reads as its own item rather than a band spanning the group.
      backgroundColor: mobileColors.controlSecondaryBg,
    },
    orgOptionDivider: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    orgOptionCopy: {
      flex: 1,
      gap: mobileSpace.xs,
      minWidth: 0,
    },
    orgOptionName: {
      ...mobileTextWeighted("cardTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    orgOptionNameCurrent: {
      ...mobileTextWeighted("cardTitle", "semibold"),
    },
    orgOptionMeta: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    footerActions: {
      // Twice the 12 an action stack opens above its buttons, on top of the
      // 20 the screen already puts between sections: these end the page
      // rather than sitting among sibling rows, so they take the wider break.
      paddingTop: mobileSpace["2xl"],
    },
    footerActionStack: {
      gap: mobileSpace.md,
    },
    switchOverlay: {
      ...StyleSheet.absoluteFill,
      alignItems: "center",
      justifyContent: "center",
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.xl,
      // `background`, not `surface`: this stands in for the whole page, and it
      // has to be opaque or the org being left reads through it.
      backgroundColor: mobileColors.background,
    },
  });
