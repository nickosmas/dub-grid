import * as React from "react";
import { Text } from "@react-email/components";
import { EmailLayout } from "./components/EmailLayout";
import { EmailGreeting, EmailSignOff } from "./components/EmailSalutation";
import { text, PREVIEW_LOGO_URL } from "./components/theme";

export type TwoFactorResetEmailProps = {
  logoUrl: string;
  /** The reset stopped before every session was ended, so "everywhere" would overclaim. */
  partial?: boolean;
  /** False when they had no finished authenticator, so none can be said to be removed. */
  authenticatorRemoved?: boolean;
};

export function twoFactorResetSubject(authenticatorRemoved: boolean): string {
  return authenticatorRemoved
    ? "Your DubGrid two-factor sign-in was reset"
    : "Set up two-factor the next time you sign in to DubGrid";
}

function resetSummary(partial: boolean, authenticatorRemoved: boolean): string {
  const devices = "Some devices may still be signed in, so sign out of any you don't recognize.";
  if (!authenticatorRemoved)
    return `${partial ? devices : "We signed you out everywhere."} The next time you sign in with your password, you'll set up an authenticator app before you continue.`;
  const next =
    "The next time you sign in with your password, you'll set up an authenticator app again before you continue.";
  return partial
    ? `We removed the authenticator app from your account. ${devices} ${next}`
    : `We removed the authenticator app from your account and signed you out everywhere. ${next}`;
}

/**
 * Tells a person that DubGrid support reset their two-factor sign-in. It names
 * no one at DubGrid and carries no reason, since the address may not be theirs.
 */
export function TwoFactorResetEmail({
  logoUrl,
  partial = false,
  authenticatorRemoved = true,
}: TwoFactorResetEmailProps) {
  const heading = authenticatorRemoved
    ? "Your two-factor sign-in was reset"
    : "Set up two-factor the next time you sign in";
  return (
    <EmailLayout logoUrl={logoUrl} preview={heading}>
      <Text {...text.heading}>{heading}</Text>
      <EmailGreeting />
      <Text {...text.paragraph}>{resetSummary(partial, authenticatorRemoved)}</Text>
      <Text {...text.paragraph}>
        If you didn&apos;t ask for this, contact support@dubgrid.com right away.
      </Text>
      <EmailSignOff />
    </EmailLayout>
  );
}

TwoFactorResetEmail.PreviewProps = {
  logoUrl: PREVIEW_LOGO_URL,
} satisfies TwoFactorResetEmailProps;

export default TwoFactorResetEmail;
