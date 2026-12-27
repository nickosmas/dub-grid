import "server-only";

import { createElement } from "react";
import { after } from "next/server";
import { render } from "@react-email/components";
import { z } from "zod";
import { API_ERRORS } from "@dubgrid/client-errors";
import { DomainReminderEmail, domainReminderSubject } from "@/emails/DomainReminderEmail";
import { getInvitationEmailConfig } from "@/features/mobile/server/invitation-email";
import { emailBaseUrl, emailOrgUrl } from "@/lib/email";
import { isFeatureEnabled } from "@/lib/feature-flags";
import logger from "@/lib/logger";
import {
  apiLimiter,
  checkRateLimit,
  emailTargetLimiter,
  hashEmail,
  peekRateLimit,
  recoverySurgeLimiter,
} from "@/lib/rate-limit";
import { sendResendEmail } from "@/lib/resend";
import * as Sentry from "@/lib/sentry";
import { getServiceClient } from "@/lib/supabase-service";

const inputSchema = z.object({ email: z.string().trim().max(320).email() });

type SignInOrganization = { org_name: string; org_slug: string };

function sourceKey(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

/**
 * "Email me my domain" from the sign-in help. Every address gets the same
 * answer before anything is looked up, and the email goes only to an address
 * that can sign in somewhere, so the response never says whether an account
 * exists (F-196).
 */
export async function handleDomainReminderRequest(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ success: false, error: API_ERRORS.INVALID_BODY }, { status: 400 });
  }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ success: false, error: API_ERRORS.INVALID_INPUT }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase();
  const targetHash = hashEmail(email);
  const limits = await Promise.all([
    checkRateLimit(apiLimiter, `domain-reminder:source:${sourceKey(request)}`),
    checkRateLimit(emailTargetLimiter, `domain-reminder:target:${targetHash}`),
    peekRateLimit(recoverySurgeLimiter, "recovery:global"),
  ]);
  if (limits.some((limit) => limit.misconfigured)) {
    return Response.json(
      { success: false, error: API_ERRORS.SERVICE_UNAVAILABLE },
      { status: 503 },
    );
  }
  const denied = limits.filter((limit) => limit.limited);
  if (denied.length > 0) {
    const retryAfter = Math.max(
      1,
      ...denied.map((limit) => (limit.reset ? Math.ceil((limit.reset - Date.now()) / 1000) : 60)),
    );
    return Response.json(
      { success: false, error: "Too many requests. Wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }
  // The same answer for every address, so it says nothing about any of them.
  if (!(await isFeatureEnabled("resend_email"))) {
    return Response.json(
      {
        success: false,
        error: "Email isn't sending right now, and we're working to fix it. Try again later.",
      },
      { status: 503 },
    );
  }
  after(() => checkRateLimit(recoverySurgeLimiter, "recovery:global"));
  after(() => sendDomainReminder(email));
  return Response.json({ success: true });
}

export async function sendDomainReminder(email: string): Promise<void> {
  try {
    const { data, error } = await getServiceClient().rpc("sign_in_organizations_for_email", {
      p_email: email,
    });
    if (error) throw error;
    const organizations = (data ?? []) as SignInOrganization[];
    if (organizations.length === 0) return;

    const config = await getInvitationEmailConfig();
    if (!config) {
      logger.warn("Domain reminder not sent: no email provider");
      return;
    }
    const reminded = organizations.map((org) => ({
      name: org.org_name,
      domain: org.org_slug,
      url: emailOrgUrl(org.org_slug),
    }));
    await sendResendEmail({
      apiKey: config.apiKey,
      from: config.from,
      to: email,
      subject: domainReminderSubject(reminded),
      html: await render(
        createElement(DomainReminderEmail, { logoUrl: emailBaseUrl(), organizations: reminded }),
      ),
    });
  } catch (error) {
    Sentry.captureException(error, { extra: { context: "domain-reminder" } });
    logger.error({ error }, "Domain reminder failed");
  }
}
