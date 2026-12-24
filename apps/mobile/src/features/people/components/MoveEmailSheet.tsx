import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { getRequiredStaffEmailError } from "@dubgrid/contracts";
import {
  LOCKED_EMAIL_TITLE,
  MOVE_EMAIL_STEPS_TITLE,
  describeLockedEmail,
  describeMoveEmailSteps,
} from "@dubgrid/domain";
import { AppText } from "../../../shared/components/AppText";
import {
  BottomSheetModal,
  SheetActions,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import { useUnsavedChangesGuard } from "../../../shared/hooks/useUnsavedChangesGuard";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileSpace, type MobileColors } from "../../../shared/theme/tokens";
import {
  PROFILE_ROW_LABEL_WIDTH,
  ProfilePanel,
  ProfileTextInput,
} from "../../profile/components/ProfilePrimitives";

/**
 * Opens from a joined person's locked email, as web's dialog does: why it can't
 * be changed here, then, for someone who lost their mailbox, the same sheet
 * grows into the move. `onMove` runs through the page's step-up, so a stale
 * session asks for a password or code first.
 */
export function MoveEmailSheet({
  visible,
  hidden = false,
  firstName,
  email: currentEmail,
  orgName,
  canMove,
  isPending,
  error,
  onDismiss,
  onMove,
}: {
  visible: boolean;
  /** Steps aside, keeping what was typed, while the identity check is up. */
  hidden?: boolean;
  firstName: string;
  email: string;
  orgName: string | null | undefined;
  /** Without it the sheet only says whose email it is to change. */
  canMove: boolean;
  isPending: boolean;
  /** Why the last move failed, shown above the actions. */
  error?: string | null;
  onDismiss: () => void;
  onMove: (email: string) => Promise<unknown> | void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [email, setEmail] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);

  // Each opening starts from the explanation, with nothing typed.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setEmail("");
      setExpanded(false);
    }
  }

  const emailError = email.trim() ? getRequiredStaffEmailError(email) : null;
  const guard = useUnsavedChangesGuard({
    isDirty: email.trim().length > 0,
    disabled: isPending,
    onClose: onDismiss,
  });

  return (
    <BottomSheetModal
      dismissDisabled={isPending}
      hasUnsavedChanges={guard.isDirty}
      overlay={<ConfirmationModal presentation="inline" {...guard.confirmationProps} />}
      header={<SheetHeader title={LOCKED_EMAIL_TITLE} />}
      scrollable
      visible={visible && !hidden}
      onDismiss={guard.requestClose}
    >
      <AppText tone="secondary" variant="body">
        {describeLockedEmail(firstName, canMove)}
      </AppText>
      {canMove && !expanded ? (
        <Button label="Move to a new email" onPress={() => setExpanded(true)} tone="neutral" />
      ) : null}
      {expanded ? (
        <>
          <ProfilePanel>
            <View style={styles.from}>
              <AppText style={styles.fromLabel} tone="secondary" variant="body">
                From
              </AppText>
              <AppText numberOfLines={1} style={styles.fromEmail} tone="muted" variant="body">
                {currentEmail}
              </AppText>
            </View>
            <ProfileTextInput
              accessibilityLabel="New email"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect={false}
              editable={!isPending}
              error={emailError}
              focused={focused}
              keyboardType="email-address"
              label="New email"
              rowLabel="To"
              value={email}
              onBlur={() => setFocused(false)}
              onChangeText={setEmail}
              onFocus={() => setFocused(true)}
            />
          </ProfilePanel>
          <AppText accessibilityRole="header" variant="bodyStrong">
            {MOVE_EMAIL_STEPS_TITLE}
          </AppText>
          <View style={styles.steps}>
            {describeMoveEmailSteps(firstName, orgName).map((step, index) => (
              <View key={step.title} style={styles.step}>
                <View style={styles.number}>
                  <AppText fit="fixed" variant="bodyStrong">
                    {index + 1}
                  </AppText>
                </View>
                <View style={styles.stepText}>
                  <AppText variant="bodyStrong">{step.title}</AppText>
                  <AppText tone="secondary" variant="body">
                    {step.detail}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
          {error ? <InlineError message={error} /> : null}
          {/* In the page rather than the sheet's footer, whose action iOS lifts
              into the bar: the steps are read first, then answered. */}
          <SheetActions
            primaryAction={
              <Button
                disabled={isPending || !email.trim() || Boolean(emailError)}
                label="Move and invite"
                loading={isPending}
                onPress={() => onMove(email)}
                tone="warning"
              />
            }
          >
            <Button
              disabled={isPending}
              label="Cancel"
              onPress={guard.requestClose}
              tone="neutral"
            />
          </SheetActions>
        </>
      ) : null}
    </BottomSheetModal>
  );
}

const NUMBER_SIZE = 26;

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    from: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    fromLabel: {
      width: PROFILE_ROW_LABEL_WIDTH,
    },
    fromEmail: {
      flex: 1,
      minWidth: 0,
    },
    steps: {
      gap: mobileSpace.md,
    },
    step: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    number: {
      alignItems: "center",
      backgroundColor: mobileColors.inputBackground,
      borderRadius: NUMBER_SIZE / 2,
      height: NUMBER_SIZE,
      justifyContent: "center",
      width: NUMBER_SIZE,
    },
    stepText: {
      flex: 1,
      minWidth: 0,
    },
  });
