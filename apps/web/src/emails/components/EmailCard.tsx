import * as React from "react";
import { Column, Link, Row, Section, Text } from "@react-email/components";
import { emailClass, emailTheme, fontStack, styles, text } from "./theme";

// A card holds facts or a code, never a sentence, and an email has one at most.

export type EmailDetail = {
  label: string;
  value: React.ReactNode;
  /** A link at the row's end, for a list whose every row leads somewhere. */
  action?: { href: string; label: string };
};

const detailLabel = { ...styles.fine, fontWeight: 500 };
const detailValue = {
  margin: "2px 0 0",
  fontSize: "15px",
  lineHeight: "22px",
  color: emailTheme.textPrimary,
  wordBreak: "break-word",
} as const;

function DetailText({ label, value }: Pick<EmailDetail, "label" | "value">) {
  return (
    <>
      <Text className={emailClass.muted} style={detailLabel}>
        {label}
      </Text>
      <Text className={emailClass.ink} style={detailValue}>
        {value}
      </Text>
    </>
  );
}

/** Facts worth finding at a glance, one under another, each with a label. */
export function EmailDetails({ details }: { details: EmailDetail[] }) {
  return (
    <Section className={emailClass.card} style={{ ...styles.card, padding: "2px 16px" }}>
      {details.map(({ label, value, action }, index) => (
        <Section
          key={label}
          className={emailClass.rule}
          style={{
            padding: "12px 0",
            borderTop: index === 0 ? "0" : `1px solid ${emailTheme.border}`,
          }}
        >
          {action ? (
            <Row>
              <Column>
                <DetailText label={label} value={value} />
              </Column>
              <Column
                align="right"
                style={{ width: "1%", paddingLeft: "12px", whiteSpace: "nowrap" }}
              >
                <Link
                  href={action.href}
                  className={emailClass.link}
                  style={{
                    fontSize: "15px",
                    lineHeight: "22px",
                    fontWeight: 600,
                    color: emailTheme.brand,
                    textDecoration: "none",
                  }}
                >
                  {action.label}
                </Link>
              </Column>
            </Row>
          ) : (
            <DetailText label={label} value={value} />
          )}
        </Section>
      ))}
    </Section>
  );
}

/** A one-time code. */
export function EmailCode({ label, code }: { label: string; code: string }) {
  return (
    <Section className={emailClass.card} style={{ ...styles.card, padding: "14px 16px" }}>
      <Text {...text.fine}>{label}</Text>
      <Text
        className={emailClass.ink}
        style={{
          margin: "4px 0 0",
          fontFamily: fontStack,
          fontSize: "28px",
          lineHeight: "36px",
          fontWeight: 700,
          letterSpacing: "0.16em",
          color: emailTheme.textPrimary,
        }}
      >
        {code}
      </Text>
    </Section>
  );
}
