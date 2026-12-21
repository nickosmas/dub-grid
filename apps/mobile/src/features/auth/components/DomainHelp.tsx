import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { ApiResponseError } from "@dubgrid/api-client";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { InlineError } from "../../../shared/components/InlineError";
import { Text } from "../../../shared/components/Text";
import { ActionButtons } from "../../../shared/components/ActionButtons";
import { requestDomainReminder } from "../../../shared/lib/api";
import { getInlineErrorMessageOrToast } from "../../../shared/lib/errors";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  MAX_FONT_SCALE,
  mobileListRow,
  mobileRadii,
  mobileRadius,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
  mobileElevation,
} from "../../../shared/theme/tokens";
import { AuthField } from "./AuthField";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type PlaceIconName = "mail" | "globe" | "people";

const PLACES: { icon: PlaceIconName; title: string; body: string }[] = [
  {
    icon: "mail",
    title: "Your invite email",
    body: "Its button opens your organization's sign-in page.",
  },
  {
    icon: "globe",
    title: "Your browser",
    body: "If you've signed in on the web, it's in the address bar.",
  },
  {
    icon: "people",
    title: "Your manager or a coworker",
    body: "Ask anyone you work with. You all use the same domain.",
  },
];

/** Line glyphs drawn here so each place reads the same on iOS and Android. */
function PlaceIcon({ name, color, size }: { name: PlaceIconName; color: string; size: number }) {
  return (
    <Svg
      fill="none"
      height={size}
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={name === "globe" ? 1.56 : 1.7}
      viewBox="0 0 24 24"
      width={size}
    >
      {name === "mail" ? (
        <>
          <Rect height={14} rx={3} width={18} x={3} y={5} />
          <Path d="M4 7l8 6 8-6" />
        </>
      ) : name === "globe" ? (
        <>
          <Circle cx={12} cy={12} r={9} />
          <Path d="M3.2 12h17.6" />
          <Path d="M12 3c-2.7 2.6-4 5.6-4 9s1.3 6.4 4 9M12 3c2.7 2.6 4 5.6 4 9s-1.3 6.4-4 9" />
        </>
      ) : (
        <>
          <Circle cx={9} cy={8.5} r={3.2} />
          <Path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
          <Circle cx={17} cy={9.5} r={2.5} />
          <Path d="M16.5 14.2c2.2.2 3.6 1.7 4 4.3" />
        </>
      )}
    </Svg>
  );
}

/**
 * What a domain is, shown rather than described: an address with its first
 * part marked, then the three places to find it.
 */
function DomainPlaces() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <View style={styles.help}>
      <View
        accessible
        accessibilityLabel="Your domain is the first part of your organization's address, as in yourorg.dubgrid.com."
        style={styles.addressCard}
      >
        <View style={styles.address}>
          <Svg
            fill="none"
            height={14}
            stroke={mobileColors.textSubtle}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.2}
            viewBox="0 0 24 24"
            width={14}
          >
            <Rect height={9} rx={2} width={14} x={5} y={11} />
            <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </Svg>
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
              <PlaceIcon color={mobileColors.brand} name={place.icon} size={26} />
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
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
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
            <PlaceIcon color={mobileColors.brand} name="mail" size={34} />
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
            We'll send your organizations and their domains to the email you sign in with.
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

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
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
      backgroundColor: mobileColors.surface,
      ...mobileElevation("card", isDark),
    },
    address: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      minHeight: 40,
      paddingHorizontal: mobileSpace.lg,
      borderRadius: mobileRadii.pill,
      backgroundColor: mobileColors.surfaceSecondary,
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
      lineHeight: 24,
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
