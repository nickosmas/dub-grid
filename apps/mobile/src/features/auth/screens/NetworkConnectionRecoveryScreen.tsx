import { NETWORK_ERROR_MESSAGE, NETWORK_ERROR_TITLE } from "@dubgrid/client-errors";
import { ApiResponseError } from "@dubgrid/api-client";
import { useEffect, useMemo } from "react";
import { SafeAreaView } from "react-native-safe-area-context";
import { StyleSheet, View } from "react-native";
import { ContentUnavailable } from "../../../shared/components/ContentUnavailable";
import { useNetworkRecovery } from "../../../shared/providers/NetworkRecoveryProvider";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { type MobileColors } from "../../../shared/theme/tokens";

/** Our server answered and failed, so the connection isn't what to check. */
const SERVER_ERROR_TITLE = "Something went wrong on our end";
const SERVER_ERROR_MESSAGE = "Your connection is fine. Try again in a few minutes.";

/**
 * Recovery surface for a signed-in session whose required bootstrap data could
 * not load. It owns the connection message so ToastProvider does not overlay
 * the same offline banner on top of it.
 */
export function NetworkConnectionRecoveryScreen({
  error = null,
  isRetrying = false,
  onRetry,
  onSignInAgain,
}: {
  /** What failed, so a server failure isn't blamed on the connection. */
  error?: unknown;
  isRetrying?: boolean;
  onRetry: () => void | Promise<void>;
  /** A way out when retrying can never work, such as unreadable stored sign-in data. */
  onSignInAgain?: () => void | Promise<void>;
}) {
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { setNetworkRecoveryActive } = useNetworkRecovery();
  const serverFailed = error instanceof ApiResponseError;

  useEffect(() => {
    setNetworkRecoveryActive(true);
    return () => setNetworkRecoveryActive(false);
  }, [setNetworkRecoveryActive]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        <ContentUnavailable
          body={serverFailed ? SERVER_ERROR_MESSAGE : NETWORK_ERROR_MESSAGE}
          iconName="cannotConnect"
          primaryAction={{ label: "Try again", loading: isRetrying, onPress: onRetry }}
          secondaryAction={
            onSignInAgain
              ? { label: "Sign in again", disabled: isRetrying, onPress: onSignInAgain }
              : undefined
          }
          title={serverFailed ? SERVER_ERROR_TITLE : NETWORK_ERROR_TITLE}
        />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: MobileColors) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: colors.background },
    content: {
      alignItems: "center",
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: 32,
    },
  });
