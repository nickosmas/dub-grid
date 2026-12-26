import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { AppText } from "../../../shared/components/AppText";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { mobileSpace } from "../../../shared/theme/tokens";
import { inviteAcceptUrl, rememberInvite } from "../lib/invite-link";

/** Long enough that a quick lookup opens the browser without a flash of the spinner. */
const PROGRESS_DELAY_MS = 400;

/**
 * Where an invite link lands. It remembers the invite's organization and the
 * invitee's first name, opens the invite page in the in-app browser to create
 * the account, and on its close hands over to the launch route: the tour,
 * sign-in already on that organization, or Home.
 */
export default function InviteLinkScreen() {
  const params = useLocalSearchParams<{ token?: string; email?: string }>();
  const mobileColors = useMobileColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: mobileSpace.md,
          backgroundColor: mobileColors.background,
        },
      }),
    [mobileColors],
  );
  const { accessToken } = useSessionState();
  const [isOpening, setIsOpening] = useState(true);
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsSlow(true), PROGRESS_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  const startedRef = useRef(false);
  const signedInRef = useRef(Boolean(accessToken));
  useEffect(() => {
    signedInRef.current = Boolean(accessToken);
  }, [accessToken]);

  const token = params.token?.trim() || null;
  const email = params.email?.trim() || null;

  // Runs once, for the link that opened this screen.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    void (async () => {
      if (token) {
        await rememberInvite(token);
        setIsOpening(false);
        // Never handed to the OS: the OS would give the link straight back
        // to this app.
        await WebBrowser.openBrowserAsync(inviteAcceptUrl(token, email), {
          controlsColor: mobileColors.brand,
          toolbarColor: mobileColors.surface,
          showTitle: true,
        }).catch(() => undefined);
      }

      if (signedInRef.current && router.canGoBack()) {
        router.back();
        return;
      }
      // A sign-in screen already under this one read the organization before
      // the invite saved it, so the launch route starts over.
      if (router.canDismiss()) router.dismissAll();
      router.replace("/");
    })();
  }, [email, mobileColors, token]);

  return (
    <View style={styles.root}>
      {token && isOpening && isSlow ? (
        <>
          <ActivityIndicator color={mobileColors.textSecondary} />
          <AppText tone="secondary" variant="body">
            Opening your invitation
          </AppText>
        </>
      ) : null}
    </View>
  );
}
