import type { PublishHistoryEntry } from "@/types";

/**
 * The in-window publish banner's lead: when, in the organization's time zone,
 * and by whom when it describes one publish. Counted across several, it names
 * the latest and nobody, since one name would wrongly cover them all. The
 * server leaves `publishedBy` out where Settings > Display hides the publisher.
 */
export function publishBannerHeadline(args: {
  latest: Pick<PublishHistoryEntry, "publishedAt" | "publishedBy">;
  /** Whether the banner counts every publish on screen, rather than the viewer's own shifts. */
  countsEveryPublish: boolean;
  publishCount: number;
  formatStamp: (isoDate: string) => string;
  nameOf: (userId: string) => string | null;
}): string {
  const { latest, countsEveryPublish, publishCount, formatStamp, nameOf } = args;
  const when = formatStamp(latest.publishedAt);
  if (countsEveryPublish && publishCount > 1) return `Last published ${when}`;
  const who = latest.publishedBy ? nameOf(latest.publishedBy) : null;
  return who ? `Published ${when} by ${who}` : `Published ${when}`;
}
