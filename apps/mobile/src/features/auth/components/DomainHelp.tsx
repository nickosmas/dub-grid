import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { ApiResponseError } from "@dubgrid/api-client";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { InlineError } from "../../../shared/components/InlineError";
import { Text } from "../../../shared/components/Text";
import { ActionButtons } from "../../../shared/components/ActionButtons";
import { requestDomainReminder } from "../../../shared/lib/api";
import { getInlineErrorMessageOrToast } from "../../../shared/lib/errors";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import {
  MAX_FONT_SCALE,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { AuthField } from "./AuthField";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The three places a domain can be found, and a way to have it emailed. */
export function DomainHelp({ onEmailMe }: { onEmailMe: () => void }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const places: [string, ReactNode][] = [
    ["In your invite email", "Its button opens your organization's sign-in page."],
    [
      "In your browser",
      <>
        If you've signed in on the web, it's the first part of the address, as in{" "}
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.strong}>
          yourorg
        </Text>
        .dubgrid.com.
      </>,
    ],
    [
      "From your manager or a coworker",
      "Everyone at your organization uses the same domain, so anyone you work with can tell you.",
    ],
  ];
  const firstPlace = useRef<View>(null);

  // Opened from a link that then goes away, so a screen reader would lose its
  // place: it moves on to the first way to find the domain instead.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (firstPlace.current && typeof AccessibilityInfo.sendAccessibilityEvent === "function") {
        AccessibilityInfo.sendAccessibilityEvent(firstPlace.current, "focus");
      }
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View style={styles.help}>
      {places.map(([title, body], index) => (
        <View
          accessible
          key={title}
          ref={index === 0 ? firstPlace : undefined}
          style={styles.place}
        >
          <View style={styles.step}>
            <Text fit="fixed" style={styles.stepNumber}>
              {index + 1}
            </Text>
          </View>
          <View style={styles.placeCopy}>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.placeTitle}>
              {title}
            </Text>
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.placeBody}>
              {body}
            </Text>
          </View>
        </View>
      ))}
      <View style={styles.emailLink}>
        <Button label="Email me my domain" tone="link" onPress={onEmailMe} />
      </View>
    </View>
  );
}

/**
 * Asks for the sign-in email and sends its organizations there. Every address
 * gets the same Check your email, account or not (F-196).
 */
export function DomainEmailSheet({
  visible,
  onDismiss,
}: {
  visible: boolean;
  onDismiss: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { pushToast } = useToast();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  function close() {
    onDismiss();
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
      debugName="Get your domain by email"
      header={<SheetHeader title={sentTo ? "Check your email" : "Get your domain by email"} />}
      visible={visible}
      onDismiss={close}
    >
      {sentTo ? (
        <View style={styles.sheetBody}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sheetText}>
            If{" "}
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.strong}>
              {sentTo}
            </Text>{" "}
            has an account, we've sent it the organizations it belongs to, each with its domain.
          </Text>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sheetAside}>
            Nothing there in a few minutes? Check spam, or ask your manager or a coworker.
          </Text>
          <ActionButtons primaryAction={<Button label="Done" onPress={close} />} />
        </View>
      ) : (
        <View style={styles.sheetBody}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.sheetText}>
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
          >
            <Button label="Cancel" tone="link" onPress={close} />
          </ActionButtons>
        </View>
      )}
    </BottomSheetModal>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    help: {
      gap: mobileSpace.md,
      paddingHorizontal: mobileSpace.sm,
    },
    place: {
      flexDirection: "row",
      gap: 12,
    },
    step: {
      alignItems: "center",
      justifyContent: "center",
      width: 22,
      height: 22,
      marginTop: 1,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: mobileColors.textMuted,
    },
    stepNumber: {
      ...mobileText.badge,
      color: mobileColors.textMuted,
    },
    placeCopy: {
      flex: 1,
    },
    placeTitle: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textPrimary,
    },
    placeBody: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
    strong: {
      fontFamily: mobileTextWeighted("meta", "semibold").fontFamily,
      color: mobileColors.textPrimary,
    },
    emailLink: {
      alignItems: "flex-start",
    },
    sheetBody: {
      gap: mobileSpace.md,
      paddingBottom: mobileSpace.lg,
    },
    sheetText: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
    sheetAside: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
    },
  });
