import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ApiResponseError } from "@dubgrid/api-client";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { InlineError } from "../../../shared/components/InlineError";
import { Text } from "../../../shared/components/Text";
import { ActionButtons } from "../../../shared/components/ActionButtons";
import { requestDomainReminder } from "../../../shared/lib/api";
import { getInlineErrorMessageOrToast } from "../../../shared/lib/errors";
import { useMobileColors, useSheetColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  MAX_FONT_SCALE,
  mobileListRow,
  mobileRadii,
  mobileRadius,
  mobileSheetNote,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { AppIcon } from "../../../shared/components/AppIcon";
import type { AppIconName } from "../../../shared/components/app-icons";
import { AuthField } from "./AuthField";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PLACES: { icon: AppIconName; title: string; body: string }[] = [
  {
    icon: "mail",
    title: "Your invite email",
    body: "Its button opens your organization's sign-in page.",
  },
  {
    icon: "domain",
    title: "Your browser",
    body: "If you've signed in on the web, it's in the address bar.",
  },
  {
    icon: "people",
    title: "Your manager or a coworker",
    body: "Ask anyone you work with. You all use the same domain.",
  },
];

/**
 * What a domain is, shown rather than described: an address with its first
 * part marked, then the three places to find it.
 */
function DomainPlaces() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);

  return (
    <View style={styles.help}>
      <View
        accessible
        accessibilityLabel="Your domain is the first part of your organization's address, as in yourorg.dubgrid.com."
        style={styles.addressCard}
      >
        <View style={styles.address}>
          <AppIcon color={mobileColors.textSubtle} name="lock" size={14} />
          <View style={styles.addressText}>
            <View style={styles.addressMark}>
              <Text fit="compact" style={styles.addressDomain}>
                yourorg
              </Text>
            </View>
            <Text fit="compact" style={styles.addressRest}>
              .dubgrid.com
            </Text>
          </View>
        </View>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.addressCaption}>
          Your domain is the first part of your organization's address.
        </Text>
      </View>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        style={styles.placesTitle}
      >
        Where to find it
      </Text>
      <View style={styles.places}>
        {PLACES.map((place) => (
          <View accessible key={place.title} style={styles.place}>
            <View style={styles.placeIcon}>
              <AppIcon color={mobileColors.brandText} name={place.icon} size={26} />
            </View>
            <View style={styles.placeCopy}>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.placeTitle}>
                {place.title}
              </Text>
              <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.placeBody}>
                {place.body}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Where to find a domain, opened only when asked. "Email me my domain" turns
 * the same sheet into a form that sends the sign-in email's organizations
 * there; every address gets the same Check your email, account or not (F-196).
 */
export function DomainHelpSheet({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const mobileColors = useSheetColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { pushToast } = useToast();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  function close() {
    onDismiss();
    setAsking(false);
    setSentTo(null);
    setError(null);
  }

  async function send() {
    if (sending) return;
    const address = email.trim();
    if (!address) {
      setError("Enter your email.");
      return;
    }
    if (!EMAIL_REGEX.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await requestDomainReminder(address);
      setSentTo(address);
    } catch (sendError) {
      setError(
        sendError instanceof ApiResponseError && sendError.status === 429
          ? "Too many requests. Wait a few minutes and try again."
          : getInlineErrorMessageOrToast(pushToast, {
              error: sendError,
              fallbackMessage: "We couldn't send that email. Try again.",
              preferInlineNetworkError: true,
            }),
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <BottomSheetModal
      debugName="Find your domain"
      header={
        <SheetHeader
          title={sentTo ? "Check your email" : asking ? "Get it by email" : "Find your domain"}
        />
      }
      visible={visible}
      onDismiss={close}
    >
      {sentTo ? (
        <View style={[styles.sheetBody, styles.sentBody]}>
          <View style={styles.sentMark}>
            <AppIcon color={mobileColors.controlSecondaryFg} name="mail" size={34} />
          </View>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sentText}>
            If{" "}
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.strong}>
              {sentTo}
            </Text>{" "}
            has an account, we've sent it the organizations it belongs to, each with its domain.
          </Text>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sheetAside}>
            Nothing there in a few minutes? Check spam, or ask your manager or a coworker.
          </Text>
        </View>
      ) : !asking ? (
        <View style={styles.sheetBody}>
          <DomainPlaces />
          {/* The sheet's close button dismisses every step; a Done or Cancel
              beside it would only repeat it. */}
          <ActionButtons>
            <Button label="Email me my domain" tone="secondary" onPress={() => setAsking(true)} />
          </ActionButtons>
        </View>
      ) : (
        <View style={styles.sheetBody}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={[styles.sheetText, styles.centered]}>
            We'll send your organizations and their domains to your email.
          </Text>
          <AuthField
            accessibilityLabel="Email"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            hasError={Boolean(error)}
            keyboardType="email-address"
            placeholder="Email"
            returnKeyType="send"
            value={email}
            onChangeText={(value) => {
              setEmail(value);
              setError(null);
            }}
            onSubmitEditing={() => void send()}
          />
          {error ? <InlineError message={error} /> : null}
          <ActionButtons
            primaryAction={
              <Button
                disabled={sending}
                label="Email me"
                loading={sending}
                onPress={() => send()}
              />
            }
          />
        </View>
      )}
    </BottomSheetModal>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    help: {
      paddingTop: mobileSpace.sm,
    },
    addressCard: {
      alignItems: "center",
      gap: mobileSpace.md,
      padding: mobileSpace.xl,
      paddingBottom: mobileSpace.lg,
      borderRadius: mobileRadii.card,
      ...mobileSheetNote(mobileColors),
    },
    address: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      minHeight: 40,
      paddingHorizontal: mobileSpace.lg,
      borderRadius: mobileRadii.pill,
      backgroundColor: mobileColors.surface,
    },
    addressText: {
      flexDirection: "row",
      alignItems: "center",
    },
    addressMark: {
      paddingHorizontal: mobileSpace.xs,
      borderRadius: mobileRadius.sm,
      backgroundColor: mobileColors.controlSecondaryBg,
    },
    addressDomain: {
      ...mobileTextWeighted("cardTitle", "semibold"),
      color: mobileColors.controlSecondaryFg,
    },
    addressRest: {
      ...mobileText.cardTitle,
      fontFamily: mobileText.body.fontFamily,
      color: mobileColors.textSubtle,
    },
    addressCaption: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      textAlign: "center",
    },
    placesTitle: {
      ...mobileTextWeighted("cardTitle", "semibold"),
      color: mobileColors.textPrimary,
      marginTop: mobileSpace["2xl"],
      marginBottom: mobileSpace.md,
      paddingHorizontal: mobileSpace.xs,
    },
    places: {
      gap: mobileSpace.lg,
      paddingHorizontal: mobileSpace.xs,
    },
    place: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: mobileSpace.md,
    },
    placeIcon: {
      alignItems: "center",
      justifyContent: "center",
      width: 32,
      height: 32,
    },
    placeCopy: {
      flex: 1,
      gap: mobileListRow.titleGap,
    },
    placeTitle: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    placeBody: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    strong: {
      fontFamily: mobileTextWeighted("body", "semibold").fontFamily,
      color: mobileColors.textPrimary,
    },
    sheetBody: {
      gap: mobileSpace.lg,
      paddingBottom: mobileSpace.lg,
    },
    sentBody: {
      alignItems: "center",
      paddingHorizontal: mobileSpace.sm,
    },
    sentMark: {
      alignItems: "center",
      justifyContent: "center",
      width: 72,
      height: 72,
      marginTop: mobileSpace.sm,
      borderRadius: 36,
      backgroundColor: mobileColors.brandSoft,
    },
    sentText: {
      ...mobileTextWeighted("cardTitle", "regular"),
      color: mobileColors.textPrimary,
      textAlign: "center",
    },
    sheetText: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    centered: {
      textAlign: "center",
    },
    sheetAside: {
      ...mobileText.body,
      color: mobileColors.textMuted,
      textAlign: "center",
    },
  });
