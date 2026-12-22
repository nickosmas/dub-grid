import type { mobileNotificationCategorySchema } from "@dubgrid/contracts";
import type { AppIconName } from "../../../shared/components/app-icons";

export type NotificationCategoryKey = (typeof mobileNotificationCategorySchema.options)[number];

/**
 * The notification categories, in the one order every surface lists them:
 * the schedule first, then requests about it, then the account. The tour's
 * permission step names them before the OS prompt and Profile > Notifications
 * lets the person tune them, so both read this list: the step promises
 * exactly what the settings control, under the same names and glyphs.
 */
export const NOTIFICATION_CATEGORIES = [
  {
    key: "schedule",
    icon: "calendar",
    title: "Schedule updates",
    detail: "One of your shifts is added, changed, or removed when a schedule is published.",
  },
  {
    key: "shift_requests",
    icon: "swap",
    title: "Shift requests",
    detail:
      "Your pickup, swap, or call-off request is answered, or someone else's needs your approval.",
  },
  {
    key: "system",
    icon: "permissions",
    title: "Account and sign-in",
    detail: "Your role or access changes, or a new device signs in to your account.",
  },
] as const satisfies ReadonlyArray<{
  key: NotificationCategoryKey;
  icon: AppIconName;
  title: string;
  detail: string;
}>;
