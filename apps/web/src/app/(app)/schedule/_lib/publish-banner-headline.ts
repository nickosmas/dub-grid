import type { PublishHistoryEntry } from "@/types";

/**
 * The in-window publish banner's lead: when, and by whom when it describes one
 * publish. Counted across several, one name would wrongly cover them all. The
 * server leaves `publishedBy` out where Settings > Display hides the publisher.
 */
export function publishBannerHeadline(args: {
  latest: Pick<PublishHistoryEntry, "publishedAt" | "publishedBy">;
  /** Whether the banner counts every publish on screen, rather than the viewer's own shifts. */
  countsEveryPublish: boolean;
  publishCount: number;
  formatRelative: (isoDate: string) => string;
  nameOf: (userId: string) => string | null;
}): string {
  const { latest, countsEveryPublish, publishCount, formatRelative, nameOf } = args;
  const when = `Published ${formatRelative(latest.publishedAt)}`;
  if (countsEveryPublish && publishCount > 1) return when;
  const who = latest.publishedBy ? nameOf(latest.publishedBy) : null;
  return who ? `${when} by ${who}` : when;
}
