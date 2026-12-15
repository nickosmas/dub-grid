import * as React from "react";
import { Text } from "@react-email/components";
import { EmailButton } from "./components/EmailButton";
import { EmailDetails } from "./components/EmailCard";
import { EmailLayout } from "./components/EmailLayout";
import { EmailGreeting, EmailSignOff } from "./components/EmailSalutation";
import { emailClass, emailTheme, text, PREVIEW_LOGO_URL } from "./components/theme";

export type DomainReminderOrganization = {
  name: string;
  /** What the app asks for, as `calmhaven`. */
  domain: string;
  /** The organization's sign-in origin, as `https://calmhaven.dubgrid.com`. */
  url: string;
};

export type DomainReminderEmailProps = {
  organizations: DomainReminderOrganization[];
  logoUrl: string;
};

export const DOMAIN_REMINDER_SUBJECT = "Your DubGrid domain";

/**
 * Answers "Email me my domain" from the sign-in help. It goes only to an
 * address that can sign in, so it may name that address's organizations.
 */
export function DomainReminderEmail({ organizations, logoUrl }: DomainReminderEmailProps) {
  const [only] = organizations;
  const single = organizations.length === 1 && only;
  const heading = single ? "Your organization's domain" : "Your organizations' domains";
  return (
    <EmailLayout logoUrl={logoUrl} preview={heading}>
      <Text {...text.heading}>{heading}</Text>
      <EmailGreeting />
      <Text {...text.paragraph}>
        {single
          ? "You asked for the domain you sign in to DubGrid with. Here it is."
          : "You asked for the domains you sign in to DubGrid with. You have an account with each of these organizations."}
      </Text>
      <Text {...text.paragraph}>
        {single
          ? "Enter it when DubGrid asks for your organization's domain."
          : "Enter one when DubGrid asks for your organization's domain."}
      </Text>
      <EmailDetails
        details={organizations.map((org) => ({
          label: org.name,
          value: (
            <span
              className={emailClass.ink}
              style={{ color: emailTheme.textPrimary, fontSize: "18px", fontWeight: 700 }}
            >
              {org.domain}
            </span>
          ),
        }))}
      />
      {single && <EmailButton href={`${only.url}/login`}>Sign in to {only.name}</EmailButton>}
      <Text {...text.paragraph}>
        If you didn&apos;t ask for this, you can ignore this email. Nothing about your account
        changed.
      </Text>
      <EmailSignOff />
    </EmailLayout>
  );
}

DomainReminderEmail.PreviewProps = {
  organizations: [
    { name: "Calm Haven", domain: "calmhaven", url: "https://calmhaven.dubgrid.com" },
    { name: "Maple Grove Care", domain: "maplegrove", url: "https://maplegrove.dubgrid.com" },
  ],
  logoUrl: PREVIEW_LOGO_URL,
} satisfies DomainReminderEmailProps;

export default DomainReminderEmail;
