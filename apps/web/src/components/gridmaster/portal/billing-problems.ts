import { displayStatusFor } from "@/components/gridmaster/gridmaster-billing-rules";
import { formatBillingStatusLabel } from "@/lib/client-facing";
import type { GridmasterBillingOrgSummary, GridmasterBillingSummary } from "@/types";
import { formatDay } from "../person/person-format";
import { plural } from "./labels";

export interface BillingProblem {
  org: GridmasterBillingOrgSummary;
  title: string;
  detail: string;
  urgent: boolean;
  fix?: "sync_seats";
}

/** What the billing summary says needs someone, most pressing first; one line per problem. */
export function billingProblems(billing: GridmasterBillingSummary | undefined): BillingProblem[] {
  if (!billing) return [];
  const problems: BillingProblem[] = [];
  const ending = new Set(billing.trialEndingSoon.map((org) => org.orgId));
  for (const org of billing.riskOrganizations) {
    if (ending.has(org.orgId)) continue;
    problems.push({
      org,
      title: `${org.orgName} has a billing problem`,
      detail: formatBillingStatusLabel(displayStatusFor(org)),
      urgent: true,
    });
  }
  for (const org of billing.trialEndingSoon) {
    problems.push({
      org,
      title: `The trial at ${org.orgName} ends soon`,
      detail: org.trialEndsAt ? `Ends ${formatDay(org.trialEndsAt)}` : "Ends soon",
      urgent: true,
    });
  }
  for (const org of billing.seatMismatches) {
    problems.push({
      org,
      title: `${org.orgName} pays for the wrong number of seats`,
      detail: `${plural(org.seats ?? 0, "seat")} in Stripe, ${plural(org.appUsers, "person", "people")} in the app`,
      urgent: false,
      fix: "sync_seats",
    });
  }
  return problems;
}
