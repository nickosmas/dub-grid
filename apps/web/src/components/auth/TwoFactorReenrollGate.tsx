"use client";

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Card, PageShell } from "@/components/auth/AuthCard";
import { useTeamHost } from "@/components/auth/team-host";
import { useAuth } from "@/components/AuthProvider";
import { isPublicRoute } from "@/components/onboarding/public-routes";
import { fetchMfaReenrollStatus } from "@/features/account/client";
import { usePermissions } from "@/hooks";
import { useLogout } from "@/hooks/useLogout";
import { queryKeys } from "@/lib/query-keys";

// Every app route mounts this gate, and almost nobody is ever held by it.
const MFASetup = dynamic(
  () => import("@/components/profile/MFASetup").then((module) => module.MFASetup),
  { ssr: false },
);

/**
 * Holds every app route on enrollment for anyone on the DubGrid team without
 * two-factor, and for anyone whose two-factor support has reset. For a reset it
 * is a recovery step, not an access boundary: their password already admitted
 * them. For the team, the server refuses the portal's requests as well.
 */
export function TwoFactorReenrollGate({ children }: { children: ReactNode }) {
  const teamHost = useTeamHost();
  const { user, isLoading } = useAuth();
  const perms = usePermissions();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const { signOut } = useLogout();
  const applies =
    Boolean(user) &&
    !isLoading &&
    !perms.isLoading &&
    !perms.isImpersonating &&
    !isPublicRoute(pathname);
  const key = queryKeys.account.mfaReenroll(user?.id ?? "anon");
  const status = useQuery({
    queryKey: key,
    queryFn: fetchMfaReenrollStatus,
    enabled: applies,
    staleTime: 60_000,
  });

  if (!applies || !status.data?.reenrollRequired) return <>{children}</>;

  const title = status.data.forTeam
    ? "Set up two-factor authentication"
    : "Set up two-factor again";
  const reason = status.data.forTeam
    ? "Everyone on the Gridmaster team signs in with two-factor authentication. Set up an authenticator app to continue."
    : "We reset two-factor sign-in on your account. Set up an authenticator app to continue.";
  const setup = (
    <MFASetup
      mfaEnabled={false}
      onStatusChange={(enabled) => {
        if (enabled) void queryClient.invalidateQueries({ queryKey: key });
      }}
    />
  );

  if (teamHost) {
    return (
      <PageShell>
        <Card>
          <h1 className="dg-auth-heading dg-auth-page-heading">{title}</h1>
          <p className="dg-auth-description">{reason}</p>
          {setup}
          <div className="dg-auth-back-link">
            <Button className="dg-auth-link dg-auth-link--subtle" onClick={() => signOut()}>
              Sign out
            </Button>
          </div>
        </Card>
      </PageShell>
    );
  }

  return (
    <main className="flex min-h-dvh items-start justify-center bg-[var(--dg-color-bg)] px-4 py-16">
      <div className="flex w-full max-w-[520px] flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1 className="dg-type-page-title">{title}</h1>
          <p className="text-[14px] leading-relaxed text-[var(--dg-color-text-secondary)]">
            {reason}
          </p>
        </div>
        <div className="dg-card">
          <div className="dg-card-body">{setup}</div>
        </div>
        <Button className="dg-btn dg-btn-ghost self-start" onClick={() => signOut()}>
          Sign out
        </Button>
      </div>
    </main>
  );
}
