import * as React from "react";
import { Column, Link, Row, Section, Text } from "@react-email/components";
import { emailClass, emailTheme, fontStack, styles, text } from "./theme";

// A card holds facts or a code, never a sentence, and an email has one at most.
// Schedule changes are the exception: a card a day, so a day's sides stay together.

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

export interface EmailDayItem {
  /** "Shift 2 (removed)", or the break between two shifts. */
  kicker: string | null;
  /** Each a run of text, with what changed in bold. */
  lines: Array<Array<{ text: string; changed?: boolean }>>;
}

export interface EmailDayRow {
  /** "Before", "After", "New", "Removed" or "Note"; null where the day only has its shifts. */
  label: string | null;
  tone: "muted" | "after" | "removed";
  /** The day's hours, when it holds more than one item. */
  total: string | null;
  items: EmailDayItem[];
}

export interface EmailDay {
  /** "YYYY-MM-DD" */
  date: string;
  rows: EmailDayRow[];
}

const DAY_HEADING = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

const dayText = { margin: 0, fontSize: "14px", lineHeight: "21px" } as const;

const DAY_TONES = {
  muted: { className: emailClass.muted, color: emailTheme.textMuted },
  after: { className: emailClass.link, color: emailTheme.brand },
  removed: { className: emailClass.danger, color: emailTheme.danger },
} as const;

function EmailDayItems({ row }: { row: EmailDayRow }) {
  return (
    <>
      {row.items.map((item, index) => (
        <React.Fragment key={index}>
          {item.kicker ? (
            <Text
              className={emailClass.muted}
              style={{
                ...styles.fine,
                margin: index === 0 ? 0 : "8px 0 0",
              }}
            >
              {item.kicker}
            </Text>
          ) : null}
          {item.lines.map((line, lineIndex) => (
            <Text
              key={lineIndex}
              className={emailClass.ink}
              style={{ ...dayText, color: emailTheme.textPrimary, wordBreak: "break-word" }}
            >
              {line.map((part, partIndex) =>
                part.changed ? (
                  <strong key={partIndex}>{part.text}</strong>
                ) : (
                  <React.Fragment key={partIndex}>{part.text}</React.Fragment>
                ),
              )}
            </Text>
          ))}
        </React.Fragment>
      ))}
    </>
  );
}

/** One day of the schedule: what it was and is now, or the one side it has. */
export function EmailDayCard({ day }: { day: EmailDay }) {
  return (
    <Section
      className={emailClass.card}
      style={{ ...styles.card, margin: "0 0 16px", padding: "14px 16px" }}
    >
      <Text
        className={emailClass.ink}
        style={{
          margin: 0,
          fontSize: "15px",
          lineHeight: "22px",
          fontWeight: 600,
          color: emailTheme.textPrimary,
        }}
      >
        {DAY_HEADING.format(new Date(`${day.date}T00:00:00Z`))}
      </Text>
      {day.rows.map((row, index) => (
        <Row key={index} style={{ marginTop: "10px" }}>
          {row.label ? (
            <Column style={{ width: "76px", verticalAlign: "top" }}>
              <Text
                className={DAY_TONES[row.tone].className}
                style={{ ...dayText, fontWeight: 600, color: DAY_TONES[row.tone].color }}
              >
                {row.label}
              </Text>
              {row.total ? (
                <Text className={emailClass.muted} style={styles.fine}>
                  {row.total}
                </Text>
              ) : null}
            </Column>
          ) : null}
          <Column style={{ verticalAlign: "top" }}>
            <EmailDayItems row={row} />
          </Column>
        </Row>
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
