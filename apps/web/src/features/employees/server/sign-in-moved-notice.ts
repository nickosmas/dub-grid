import "server-only";

import { createElement } from "react";
import { after } from "next/server";
import { render } from "@react-email/components";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AccessReturnedEmail } from "@/emails/AccessReturnedEmail";
import { SignInMovedEmail } from "@/emails/SignInMovedEmail";
import { getInvitationEmailConfig } from "@/features/mobile/server/invitation-email";
import { emailBaseUrl, sanitizeHeaderValue } from "@/lib/email";
import logger from "@/lib/logger";
import { sendResendEmail } from "@/lib/resend";
import * as Sentry from "@/lib/sentry";

interface NoticeInput {
  email: string | null | undefined;
  orgId: string;
}

/** Tells the old address that a staff record left it. It never prints the new address. */
export function scheduleSignInMovedNotice(serviceClient: SupabaseClient, input: NoticeInput): void {
  scheduleNotice(serviceClient, input, {
    subject: (orgName) => `Your access to ${orgName} changed`,
    template: SignInMovedEmail,
    context: "sign-in-moved-notice",
  });
}

/** Tells the old address that the move was undone and it opens the organization again. */
export function scheduleAccessReturnedNotice(
  serviceClient: SupabaseClient,
  input: NoticeInput,
): void {
  scheduleNotice(serviceClient, input, {
    subject: (orgName) => `You can open ${orgName} again`,
    template: AccessReturnedEmail,
    context: "access-returned-notice",
  });
}

/** Runs past the response because the change has already happened. */
function scheduleNotice(
  serviceClient: SupabaseClient,
  { email, orgId }: NoticeInput,
  notice: {
    subject: (orgName: string) => string;
    template: typeof SignInMovedEmail | typeof AccessReturnedEmail;
    context: string;
  },
): void {
  if (!email) return;
  after(async () => {
    try {
      const config = await getInvitationEmailConfig();
      if (!config) return;
      const { data: organization } = await serviceClient
        .from("organizations")
        .select("name")
        .eq("id", orgId)
        .maybeSingle();
      const orgName = (organization?.name as string | null) || "your organization";
      await sendResendEmail({
        apiKey: config.apiKey,
        from: config.from,
        orgId,
        to: email,
        subject: sanitizeHeaderValue(notice.subject(orgName)),
        html: await render(createElement(notice.template, { orgName, logoUrl: emailBaseUrl() })),
      });
    } catch (error) {
      Sentry.captureException(error, { extra: { context: notice.context } });
      logger.error({ error, context: notice.context }, "Access notice failed");
    }
  });
}
