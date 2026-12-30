import type { ClientFeatureFlags } from "@/lib/feature-flags";

/**
 * What people are told while DubGrid has a feature switched off. The app-wide
 * banner, the controls it disables and the Gridmaster's confirmation all read
 * from here, so what the Gridmaster is shown is what people see.
 */

/** The features announced across the app. */
export type AnnouncedFeature = Extract<
  keyof ClientFeatureFlags,
  "stripe" | "email" | "reports" | "csvImport" | "csvExport" | "printing"
>;

export interface OutageViewer {
  canSeeBilling: boolean;
  canManageStaff: boolean;
  canOpenReports: boolean;
}

interface Announcement {
  feature: AnnouncedFeature;
  /** The feature inside a sentence that names several. */
  name: string;
  message: string;
  sees: (viewer: OutageViewer) => boolean;
}

const everyone = () => true;

// In the order a sentence names them.
const ANNOUNCEMENTS: readonly Announcement[] = [
  {
    feature: "stripe",
    name: "billing",
    message:
      "Billing is unavailable right now, and we're working to bring it back. Your organization stays open.",
    sees: (viewer) => viewer.canSeeBilling,
  },
  {
    feature: "email",
    name: "email",
    message:
      "Email isn't sending right now, and we're working to fix it. Your alerts still arrive in the app.",
    sees: everyone,
  },
  {
    feature: "reports",
    name: "reports",
    message:
      "Reports are unavailable right now, and we're working to bring them back. Your schedule and hours are still recorded.",
    sees: (viewer) => viewer.canOpenReports,
  },
  {
    feature: "csvImport",
    name: "importing staff",
    message: "Importing staff is unavailable right now. We're working to bring it back.",
    sees: (viewer) => viewer.canManageStaff,
  },
  {
    feature: "csvExport",
    name: "exports",
    message: "Exports are unavailable right now. We're working to bring them back.",
    sees: everyone,
  },
  {
    feature: "printing",
    name: "printing",
    message: "Printing is unavailable right now. We're working to bring it back.",
    sees: everyone,
  },
];

export function outageMessage(feature: AnnouncedFeature): string {
  return ANNOUNCEMENTS.find((entry) => entry.feature === feature)!.message;
}

function joinNames(names: string[]): string {
  if (names.length < 3) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The one sentence this person sees, or null when nothing they use is off. */
export function describeOutage(
  flags: ClientFeatureFlags,
  viewer: OutageViewer,
): { features: AnnouncedFeature[]; message: string } | null {
  const off = ANNOUNCEMENTS.filter((entry) => !flags[entry.feature] && entry.sees(viewer));
  if (off.length === 0) return null;
  const features = off.map((entry) => entry.feature);
  if (off.length === 1) return { features, message: off[0]!.message };
  const names = joinNames(off.map((entry) => entry.name));
  return {
    features,
    message: `${names.charAt(0).toUpperCase()}${names.slice(1)} are unavailable right now. We're working to bring them back.`,
  };
}

/** Why a control is off, said at the control. */
export const OUTAGE_REASONS = {
  import: "Importing is unavailable right now. We're working to bring it back.",
  export: "Exports are unavailable right now. We're working to bring them back.",
  print: "Printing is unavailable right now. We're working to bring it back.",
  invite:
    "We can't send invitations right now, and we're working to fix it. Add them now and invite them later.",
  sendInvitation:
    "We can't send invitations right now, and we're working to fix it. Try again later.",
  billing:
    "We're working to bring billing back. If your trial ends before then, your organization stays open.",
  // A lock that came before the outage stands, so this promises nothing about it.
  billingLocked: "Billing is unavailable right now. We're working to bring it back.",
} as const;

export const REPORTS_OUTAGE = {
  title: "Reports are unavailable right now",
  body: "We're working to bring them back. Your schedule and hours are still recorded.",
} as const;
