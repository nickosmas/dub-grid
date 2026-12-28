import * as React from "react";
import { Text } from "@react-email/components";
import { INVITATION_LIFETIME_HOURS } from "@dubgrid/domain";
import { EmailButton } from "./components/EmailButton";
import { EmailLayout } from "./components/EmailLayout";
import { EmailGreeting, EmailSignOff } from "./components/EmailSalutation";
import { PREVIEW_LOGO_URL, styles, text } from "./components/theme";

export type TeamInviteEmailProps = { joinUrl: string; logoUrl: string };

export const TEAM_INVITE_SUBJECT = "You're invited to the DubGrid team";

/** It names nobody and no role, since a mistyped address reaches a stranger. */
export function TeamInviteEmail({ joinUrl, logoUrl }: TeamInviteEmailProps) {
  return (
    <EmailLayout logoUrl={logoUrl} preview={TEAM_INVITE_SUBJECT}>
      <Text {...text.heading}>{TEAM_INVITE_SUBJECT}</Text>
      <EmailGreeting />
      <Text {...text.paragraph}>
        Set your password to join. Then sign in and set up two-factor, which everyone on the team
        uses.
      </Text>
      <EmailButton href={joinUrl}>Set your password</EmailButton>
      <Text {...text.paragraph}>
        This link works for {INVITATION_LIFETIME_HOURS} hours. If it runs out, ask whoever invited
        you to send another.
      </Text>
      <Text {...text.fine} style={{ ...styles.fine, margin: "0 0 4px" }}>
        If the button doesn&apos;t work, copy and paste this link into your browser:
      </Text>
      <Text {...text.fine} style={{ ...styles.fine, wordBreak: "break-all", margin: "0 0 20px" }}>
        {joinUrl}
      </Text>
      <Text {...text.paragraph}>
        If you didn&apos;t expect this email, you can safely ignore it.
      </Text>
      <EmailSignOff />
    </EmailLayout>
  );
}

TeamInviteEmail.PreviewProps = {
  joinUrl: "https://gridmaster.dubgrid.com/auth/join?token=demo-token",
  logoUrl: PREVIEW_LOGO_URL,
} satisfies TeamInviteEmailProps;

export default TeamInviteEmail;
