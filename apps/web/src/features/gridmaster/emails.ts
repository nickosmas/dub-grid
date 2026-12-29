import type { EmailDeliveryStatus } from "@/lib/email-deliveries";

export type { EmailDeliveryStatus };

/** What a list of emails can be narrowed to. */
export const EMAIL_RESULTS = {
  "not-delivered": ["failed", "bounced", "blocked"],
  waiting: ["sent", "delayed"],
  delivered: ["delivered"],
  spam: ["complained"],
} as const satisfies Record<string, readonly EmailDeliveryStatus[]>;
export type EmailResult = keyof typeof EMAIL_RESULTS;
export const EMAIL_RESULT_KEYS = Object.keys(EMAIL_RESULTS) as [EmailResult, ...EmailResult[]];

export interface GridmasterEmail {
  id: number;
  recipient: string;
  subject: string;
  orgId: string | null;
  orgName: string | null;
  status: EmailDeliveryStatus;
  statusAt: string;
  sentAt: string;
  /** What the provider or the receiving server said, word for word. */
  problem: string | null;
  /** The invitation it carried, while that can still be accepted or sent again. */
  invitation: { id: string; orgId: string; email: string; version: string } | null;
}

export interface GridmasterEmailPage {
  emails: GridmasterEmail[];
  hasNext: boolean;
  /** Off until Resend is told where to report, when nothing gets past Sent. */
  connected: boolean;
}

export const EMAIL_STATUS: Record<
  EmailDeliveryStatus,
  { label: string; tone: "neutral" | "success" | "danger" | "warning"; meaning: string }
> = {
  sent: {
    label: "Sent",
    tone: "neutral",
    meaning: "Resend accepted it. No delivery result yet.",
  },
  delayed: {
    label: "Delayed",
    tone: "warning",
    meaning: "The receiving server couldn't take it yet. Resend keeps trying.",
  },
  delivered: {
    label: "Delivered",
    tone: "success",
    meaning: "The receiving server accepted it. It can still be in the spam folder.",
  },
  failed: { label: "Failed", tone: "danger", meaning: "It was never sent." },
  bounced: {
    label: "Bounced",
    tone: "danger",
    meaning: "The receiving server refused it. Check that the address is right.",
  },
  blocked: {
    label: "Blocked",
    tone: "danger",
    meaning:
      "Resend no longer sends to this address. Remove it from the suppression list in Resend before sending again.",
  },
  complained: {
    label: "Marked as spam",
    tone: "warning",
    meaning: "It arrived, and the person marked it as spam.",
  },
};
