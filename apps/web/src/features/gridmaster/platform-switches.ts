import { PAYMENTS_RETURN_DAYS } from "@dubgrid/domain";
import { ACCOUNTS_DELETED_A_DAY } from "./deleted-accounts";
import { outageMessage } from "@/lib/feature-outage";

/**
 * Every switch the code checks, in the order the Gridmaster page lists them.
 * One with no row yet is on: `isFeatureEnabled` reads a missing key that way,
 * and turning it off is what creates the row. One that `startsOff` is the reverse.
 */
export interface PlatformSwitch {
  key: string;
  kind: "feature" | "job";
  label: string;
  /**
   * Off until someone turns it on, for a job whose work can't be undone.
   * Reading it with `isSwitchedOn` keeps it off when the switches can't be read.
   */
  startsOff?: true;
  /** What happens while it is off. */
  whenOff: string;
  /** What turning it on does, when that is more than coming back. */
  whenOn?: string;
  /** What the people it affects are told, exactly as they read it. */
  notice?: { audience: string; message: string };
}

export const PLATFORM_SWITCHES: readonly PlatformSwitch[] = [
  {
    key: "mobile_api",
    kind: "feature",
    label: "Mobile App",
    whenOff: "Everyone in the phone app sees a full screen that sends them to the web.",
    notice: {
      audience: "Everyone in the phone app will see",
      message:
        "The app is unavailable right now. We're working to bring it back. You can still see your schedule on the web.",
    },
  },
  {
    key: "stripe",
    kind: "feature",
    label: "Billing & Checkout",
    whenOff:
      "Nobody can subscribe or manage a plan. Super Admins see a notice. No organization locks because it couldn't pay. Payments and cancellations Stripe reports are still recorded.",
    whenOn: `Everyone can pay again right away. An organization whose time to pay ran out meanwhile, or runs out within ${PAYMENTS_RETURN_DAYS} days, gets ${PAYMENTS_RETURN_DAYS} days from now. Its Super Admins are told the date.`,
    notice: { audience: "Super Admins will see", message: outageMessage("stripe") },
  },
  {
    key: "resend_email",
    kind: "feature",
    label: "Outbound Email",
    whenOff:
      "No invitations, alert emails or billing emails go out, and they aren't sent later. Everyone on the web sees a notice.",
    notice: { audience: "Everyone on the web will see", message: outageMessage("email") },
  },
  {
    key: "reports",
    kind: "feature",
    label: "Reports",
    whenOff: "Nobody can open or export a report. People who use Reports see a notice.",
    notice: { audience: "People who use Reports will see", message: outageMessage("reports") },
  },
  {
    key: "csv_import",
    kind: "feature",
    label: "Employee CSV Import",
    whenOff: "Import is disabled. People who manage staff see a notice.",
    notice: { audience: "People who manage staff will see", message: outageMessage("csvImport") },
  },
  {
    key: "csv_export",
    kind: "feature",
    label: "CSV Export",
    whenOff: "Every CSV export is disabled. Everyone on the web sees a notice.",
    notice: { audience: "Everyone on the web will see", message: outageMessage("csvExport") },
  },
  {
    key: "printing",
    kind: "feature",
    label: "Schedule Printing",
    whenOff: "Printing is disabled. Everyone on the web sees a notice.",
    notice: {
      audience: "Everyone on the web will see",
      message: outageMessage("printing"),
    },
  },
  {
    key: "sentry",
    kind: "feature",
    label: "Error Reporting",
    whenOff: "We stop receiving crash reports. Customers see nothing.",
  },
  {
    key: "posthog",
    kind: "feature",
    label: "Product Analytics",
    whenOff: "We stop collecting usage data. Customers see nothing.",
  },
  {
    key: "cron_trial_expiry",
    kind: "job",
    label: "Trial Expiry Reminders",
    whenOff:
      "Nobody is reminded that a trial is ending, has ended or has locked their organization. Trials still end on time.",
  },
  {
    key: "cron_expire_requests",
    kind: "job",
    label: "Expired Requests and Invitations",
    whenOff:
      "Nobody is told that a shift request or invitation expired. Both still stop working on time.",
  },
  {
    key: "cron_return_from_away",
    kind: "job",
    label: "Planned Status Changes",
    whenOff:
      "Dated status changes don't happen: returns from Away, suspensions, last days and restores. Each has to be made by hand.",
  },
  {
    key: "cron_purge_archived_orgs",
    kind: "job",
    label: "Archived Organization Deletion",
    whenOff:
      "The data of archived organizations is kept past its 90 days instead of being deleted.",
  },
  {
    key: "cron_unused_accounts",
    kind: "job",
    label: "Unused Account Deletion",
    startsOff: true,
    whenOff: "Unused accounts stay until someone deletes them by hand.",
    whenOn: `Accounts nobody can use are deleted once they are due, up to ${ACCOUNTS_DELETED_A_DAY} a day. This can't be undone. Each person is emailed, and their history stays. Check who is due first: open People, then Other accounts.`,
  },
  {
    key: "cron_sandbox_cleanup",
    kind: "job",
    label: "Practice Mode Cleanup",
    whenOff: "Old Practice Mode data is kept longer. Nobody practicing is affected.",
  },
  {
    key: "cron_prune_notifications",
    kind: "job",
    label: "Old Alert Cleanup",
    whenOff: "Read alerts are kept past 180 days and email records past 90. Customers see nothing.",
  },
  {
    key: "cron_remove_old_details",
    kind: "job",
    label: "Old Personal Detail Removal",
    whenOff:
      "IP addresses, browsers and DubGrid team details stay in old records past their limits. Our Privacy Policy promises customers 12 months, so don't leave this off.",
  },
];

export function platformSwitch(key: string): PlatformSwitch | undefined {
  return PLATFORM_SWITCHES.find((entry) => entry.key === key);
}

/** How a switch reads before anyone has changed it. */
export const startsOn = (key: string): boolean => !platformSwitch(key)?.startsOff;
