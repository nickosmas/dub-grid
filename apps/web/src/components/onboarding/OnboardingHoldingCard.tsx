"use client";

import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { PageShell, Card } from "@/components/auth/AuthCard";
import { AuthStateCard } from "@/components/auth/AuthStateCard";
import { DubGridStackedLockup } from "@/components/Logo";
import { useLogout } from "@/hooks/useLogout";

interface OnboardingHoldingCardProps {
  heading: string;
  message: React.ReactNode;
  actionLabel: string;
  onAction: () => void | Promise<unknown>;
  actionLoading?: boolean;
}

/**
 * The one card for every screen that holds a signed-in person outside the app
 * (setup in progress, a workspace that won't load, no organization yet): the
 * sign-in surface, with Sign out and the way forward side by side.
 */
export default function OnboardingHoldingCard({
  heading,
  message,
  actionLabel,
  onAction,
  actionLoading = false,
}: OnboardingHoldingCardProps) {
  const { signOut } = useLogout();

  return (
    <PageShell>
      <Card>
        <div className="dg-auth-logo-block dg-auth-logo-block--spacious">
          <DubGridStackedLockup />
        </div>

        <AuthStateCard heading={heading} message={message}>
          <div className="dg-auth-gate-actions">
            <Button
              className="dg-btn dg-btn-secondary dg-btn-lg"
              onClick={() => signOut()}
              type="button"
            >
              Sign out
            </Button>
            <Button
              className="dg-btn dg-btn-primary dg-btn-lg"
              onClick={onAction}
              disabled={actionLoading}
              type="button"
            >
              <ButtonLoading loading={actionLoading}>{actionLabel}</ButtonLoading>
            </Button>
          </div>
        </AuthStateCard>
      </Card>
    </PageShell>
  );
}
