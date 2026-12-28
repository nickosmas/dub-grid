import * as React from "react";
import { Text } from "@react-email/components";
import { EmailLayout } from "./components/EmailLayout";
import { EmailGreeting, EmailSignOff } from "./components/EmailSalutation";
import { text, PREVIEW_LOGO_URL } from "./components/theme";

export type AccessReturnedEmailProps = {
  orgName: string;
  logoUrl: string;
};

/** Sent to the old address when a move to a new email is undone. */
export function AccessReturnedEmail({ orgName, logoUrl }: AccessReturnedEmailProps) {
  return (
    <EmailLayout logoUrl={logoUrl} preview={`You can open ${orgName} again`} organization={orgName}>
      <Text {...text.heading}>You can open {orgName} again</Text>
      <EmailGreeting />
      <Text {...text.paragraph}>
        Your staff record at <strong>{orgName}</strong> uses this email address again. Sign in with
        it and your password, as you did before.
      </Text>
      <Text {...text.paragraph}>
        If you didn&apos;t expect this, contact support@dubgrid.com right away and we&apos;ll help.
      </Text>
      <EmailSignOff />
    </EmailLayout>
  );
}

AccessReturnedEmail.PreviewProps = {
  orgName: "Acme Health",
  logoUrl: PREVIEW_LOGO_URL,
} satisfies AccessReturnedEmailProps;

export default AccessReturnedEmail;
