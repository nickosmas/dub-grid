import { useMemo, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { AppColors } from "../../../shared/components/DayPage";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import type { RememberedOrg } from "../../../shared/lib/session";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadii,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { ProfileList } from "../../profile/components/ProfilePrimitives";
import { AuthField } from "./AuthField";

/** Shown before Show all, as on the web. */
export const COLLAPSED_COUNT = 3;
/** Past this many, the sheet gets a search field, as the web's list gets a filter. */
export const SEARCH_FROM = 6;

export function matchesOrganization(org: RememberedOrg, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || (org.name ?? "").toLowerCase().includes(q) || org.slug.includes(q);
}

/**
 * The organizations this phone has signed in to, newest first: three, then
 * Show all, which opens them all in a sheet. Touching and holding a row offers
 * to forget it.
 */
export function OrganizationChoices({
  organizations,
  onChoose,
  onForget,
}: {
  organizations: RememberedOrg[];
  onChoose: (org: RememberedOrg) => void;
  onForget: (slug: string) => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [forgetting, setForgetting] = useState<RememberedOrg | null>(null);
  const collapsible = organizations.length > COLLAPSED_COUNT;
  const shown = collapsible ? organizations.slice(0, COLLAPSED_COUNT) : organizations;
  const searchable = organizations.length >= SEARCH_FROM;
  const matches = searchable
    ? organizations.filter((org) => matchesOrganization(org, query))
    : organizations;

  function rows(list: RememberedOrg[], choose: (org: RememberedOrg) => void) {
    return list.map((org, index) => (
      <OrganizationRow
        key={org.slug}
        isLast={index === list.length - 1}
        org={org}
        onChoose={() => choose(org)}
        onForget={() => setForgetting(org)}
      />
    ));
  }

  return (
    <>
      <ProfileList>
        {rows(shown, onChoose)}
        {collapsible ? (
          <PressableRow
            accessibilityLabel={`Show all ${organizations.length} organizations`}
            style={styles.showAll}
            onPress={() => {
              setQuery("");
              setSheetOpen(true);
            }}
          >
            <Text fit="compact" style={styles.showAllLabel}>
              Show all {organizations.length} organizations
            </Text>
          </PressableRow>
        ) : null}
      </ProfileList>

      <AppColors>
        <BottomSheetModal
          debugName="Your organizations"
          expandable
          header={<SheetHeader title="Your organizations" />}
          scrollable
          visible={sheetOpen && collapsible}
          onDismiss={() => setSheetOpen(false)}
        >
          <View style={styles.sheetBody}>
            {searchable ? (
              <AuthField
                accessibilityLabel="Find an organization"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
                clearButtonMode="while-editing"
                placeholder="Find an organization"
                returnKeyType="search"
                value={query}
                onChangeText={setQuery}
              />
            ) : null}
            {matches.length > 0 ? (
              <ProfileList>
                {rows(matches, (org) => {
                  setSheetOpen(false);
                  onChoose(org);
                })}
              </ProfileList>
            ) : (
              <Text
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={styles.empty}
              >
                None of your organizations match &ldquo;{query.trim()}&rdquo;. Try its domain
                instead.
              </Text>
            )}
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.footnote}>
              Touch and hold an organization to forget it.
            </Text>
          </View>
        </BottomSheetModal>

        <ConfirmationModal
          body="It comes off this phone's list. You can still sign in to it with its domain."
          confirmLabel="Forget"
          confirmTone="danger"
          title={`Forget ${forgetting?.name ?? forgetting?.slug ?? ""}?`}
          visible={forgetting !== null}
          onCancel={() => setForgetting(null)}
          onConfirm={() => {
            if (forgetting) onForget(forgetting.slug);
            setForgetting(null);
          }}
        />
      </AppColors>
    </>
  );
}

function OrganizationRow({
  org,
  isLast,
  onChoose,
  onForget,
}: {
  org: RememberedOrg;
  isLast: boolean;
  onChoose: () => void;
  onForget: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const name = org.name ?? org.slug;

  return (
    <PressableRow
      accessibilityActions={[{ name: "forget", label: "Forget" }]}
      accessibilityLabel={org.name ? `${name}, ${org.slug}` : name}
      style={[
        styles.row,
        IS_NATIVE_LIST && styles.rowNative,
        !isLast && !IS_NATIVE_LIST && styles.rowDivider,
      ]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === "forget") onForget();
      }}
      onLongPress={onForget}
      onPress={onChoose}
    >
      <View style={styles.rowCopy}>
        <Text numberOfLines={1} style={styles.name}>
          {name}
        </Text>
        {org.name ? (
          <Text numberOfLines={1} style={styles.domain}>
            {org.slug}
          </Text>
        ) : null}
      </View>
      <Ionicons color={mobileColors.textSubtle} name="chevron-forward" size={20} />
      {!isLast && IS_NATIVE_LIST ? <View style={styles.insetDivider} /> : null}
    </PressableRow>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      alignItems: "center",
      flexDirection: "row",
      gap: 12,
      minHeight: 66,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: mobileColors.surface,
    },
    rowNative: {
      minHeight: 52,
      paddingVertical: mobileSpace.md,
    },
    rowDivider: {
      borderBottomColor: mobileColors.borderSubtle,
      borderBottomWidth: StyleSheet.hairlineWidth,
    },
    insetDivider: {
      position: "absolute",
      bottom: 0,
      right: 0,
      left: 16,
      height: StyleSheet.hairlineWidth,
      backgroundColor: mobileColors.borderSubtle,
    },
    rowCopy: {
      flex: 1,
      minWidth: 0,
    },
    name: {
      ...mobileTextWeighted("cardTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    domain: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    showAll: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",
      minHeight: 52,
      paddingHorizontal: 16,
      backgroundColor: mobileColors.surface,
      borderTopColor: mobileColors.borderSubtle,
      borderTopWidth: StyleSheet.hairlineWidth,
    },
    showAllLabel: {
      ...mobileTextWeighted("body", "semibold"),
      color: mobileColors.brand,
    },
    sheetBody: {
      gap: mobileSpace.md,
      paddingBottom: mobileSpace.lg,
    },
    empty: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      textAlign: "center",
      paddingVertical: mobileSpace.lg,
      borderRadius: mobileRadii.card,
    },
    footnote: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      paddingHorizontal: mobileSpace.lg,
    },
  });
