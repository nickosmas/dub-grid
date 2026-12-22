import * as React from "react";
import { Text } from "@react-email/components";
import { EmailButton } from "./components/EmailButton";
import { EmailDetails } from "./components/EmailCard";
import { EmailLayout } from "./components/EmailLayout";
import { EmailGreeting, EmailSignOff } from "./components/EmailSalutation";
import {
  emailClass,
  emailHighlightDarkCss,
  emailTheme,
  text,
  PREVIEW_LOGO_URL,
} from "./components/theme";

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

/** With one organization the subject is the answer, readable from the notification. */
export function domainReminderSubject(organizations: DomainReminderOrganization[]): string {
  const [only] = organizations;
  return organizations.length === 1 && only
    ? `Your DubGrid domain is ${only.domain}`
    : "Your DubGrid domains";
}

function domainReminderPreview(organizations: DomainReminderOrganization[]): string {
  const [only] = organizations;
  return organizations.length === 1 && only
    ? `Enter ${only.domain} when DubGrid asks for your organization's domain.`
    : organizations.map((org) => `${org.domain} for ${org.name}`).join(", ");
}

/** The address with its domain highlighted, as the sign-in help draws it. */
function Address({ org }: { org: DomainReminderOrganization }) {
  const host = new URL(org.url).host;
  const rest = host.startsWith(org.domain) ? host.slice(org.domain.length) : `.${host}`;
  return (
    <span style={{ fontSize: "18px", lineHeight: "26px" }}>
      <span
        className={emailClass.mark}
        style={{
          backgroundColor: emailTheme.markBg,
          color: emailTheme.markText,
          padding: "1px 4px",
          borderRadius: "5px",
          fontWeight: 600,
        }}
      >
        {org.domain}
      </span>
      {rest}
    </span>
  );
}

/**
 * Answers "Email me my domain" from the sign-in help. It goes only to an
 * address that can sign in, so it may name that address's organizations.
 */
export function DomainReminderEmail({ organizations, logoUrl }: DomainReminderEmailProps) {
  const [only] = organizations;
  const single = organizations.length === 1 && only;
  return (
    <EmailLayout
      logoUrl={logoUrl}
      preview={domainReminderPreview(organizations)}
      extraDarkCss={emailHighlightDarkCss}
    >
      <Text {...text.heading}>{single ? "Your DubGrid domain" : "Your DubGrid domains"}</Text>
      <EmailGreeting />
      <Text {...text.paragraph}>
        {single
          ? "Your domain is the highlighted part of your organization's address. Enter it when DubGrid asks for your organization's domain."
          : "You have an account with each of these organizations. Your domain is the highlighted part of an address: enter the one you want when DubGrid asks for your organization's domain."}
      </Text>
      <EmailDetails
        details={organizations.map((org) => ({
          label: org.name,
          value: <Address org={org} />,
          action: single ? undefined : { href: `${org.url}/login`, label: "Sign in" },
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
