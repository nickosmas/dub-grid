import { useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { inviteAcceptUrl, rememberInvite } from "../lib/invite-link";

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
    () => StyleSheet.create({ root: { flex: 1, backgroundColor: mobileColors.background } }),
    [mobileColors],
  );
  const { accessToken } = useSessionState();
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

  return <View style={styles.root} />;
}
