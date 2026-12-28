"use client";

import { useTeamHost } from "@/components/auth/team-host";
import type { LogoutReason } from "./RunLogoutTeardown";

/** What the page says on the way out. The team is told plainly, and why when they didn't choose it. */
export function GoodbyeWords({
  headline,
  subline,
  reason,
}: {
  headline: string;
  subline: string;
  reason: LogoutReason | null;
}) {
  const teamHost = useTeamHost();
  if (teamHost) {
    return (
      <>
        <h1 className="dg-auth-heading dg-auth-page-heading mb-5!">You&apos;re signed out</h1>
        {reason === "inactivity" ? (
          <p className="dg-auth-description">
            There was no activity for 30 minutes. Sign in to return to the page you had open.
          </p>
        ) : null}
      </>
    );
  }
  return (
    <>
      <h1 className="dg-auth-goodbye__headline">{headline}</h1>
      <p className="dg-auth-goodbye__subline">{subline}</p>
    </>
  );
}
