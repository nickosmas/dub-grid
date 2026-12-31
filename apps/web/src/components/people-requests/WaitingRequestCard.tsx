"use client";

import Link from "next/link";
import { describePeopleRequestAsk, describePeopleRequestDay } from "@dubgrid/domain";
import { StatusCard } from "@/components/ui/StatusCard";
import type { ProfileChangeRequest } from "@/features/account/client";

/** What this person is waiting on the viewer for, at the top of their page. */
export function WaitingRequestCard({
  requests,
  href,
  timeZone,
}: {
  /** Those the viewer can answer, the longest waiting first. */
  requests: readonly ProfileChangeRequest[];
  href: string;
  timeZone: string | null;
}) {
  const [first] = requests;
  if (!first) return null;
  const several = requests.length > 1;
  return (
    <StatusCard
      aria-label="Waiting request"
      icon="pending"
      title={several ? `${requests.length} requests waiting` : describePeopleRequestAsk(first)}
      detail={`${several ? "First asked" : "Asked"} ${describePeopleRequestDay(first.createdAt, timeZone)}`}
      action={
        <Link href={href} scroll={false} className="dg-btn dg-btn-secondary dg-btn-sm">
          Review
        </Link>
      }
    />
  );
}
