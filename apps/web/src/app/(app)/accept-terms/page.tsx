"use client";

import { useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageShell } from "@/components/auth/AuthCard";
import AuthTransitionScreen from "@/components/AuthTransitionScreen";
import { useSignInSettleDeadline } from "@/components/RouteGuards";
import TermsAcceptanceCard from "@/components/auth/TermsAcceptanceCard";
import { useAuth } from "@/components/AuthProvider";
import { useLogout, useTermsAcceptanceStatus } from "@/hooks";
import { queryKeys } from "@/lib/query-keys";
import { CURRENT_TERMS_VERSION } from "@/features/account/shared/terms";
import { recordCurrentTermsAcceptance, signOutFromBrowser } from "@/features/account/client";
import { getWebAuthRecoveryMessage } from "@/lib/auth-recovery";
import { isRetryableAuthRecoveryError } from "@dubgrid/client-errors";
import { settleWithRequestTimeout } from "@/lib/fetch-with-timeout";
import { parseInternalDestination, POST_LOGIN_DESTINATION } from "@/lib/auth/integrity-contract";
import {
  consumeAuthTransition,
  markAuthTransition,
  useAuthTransitionPending,
} from "@/lib/auth-transition";

export default function AcceptTermsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user, isLoading: authLoading } = useAuth();
  const { data: terms, isLoading: termsLoading } = useTermsAcceptanceStatus();
  const { signOut } = useLogout();
  const acceptingRef = useRef(false);
  const authTransitionPending = useAuthTransitionPending();

  const next = parseInternalDestination(searchParams.get("next"), POST_LOGIN_DESTINATION);

  // Redirect unauth users to /login (preserving `next`), but not while a
  // sign-in's session is still settling: the browser syncs its auth client
  // alongside this page's load. A session that never arrives goes back to
  // /login on the same deadline as ProtectedRoute.
  useEffect(() => {
    if (!authLoading && !user && !authTransitionPending) {
      router.replace(`/login?next=${encodeURIComponent(`/accept-terms?next=${next}`)}`);
    }
  }, [authLoading, user, next, router, authTransitionPending]);
  useSignInSettleDeadline(authTransitionPending && !authLoading && !user);

  // If terms are already accepted, jump straight to next — never flash the card.
  useEffect(() => {
    if (!termsLoading && terms?.acceptedCurrentTerms) {
      router.replace(next);
    }
  }, [termsLoading, terms, next, router]);

  const accept = useMutation({
    mutationFn: recordCurrentTermsAcceptance,
    onSuccess: () => {
      if (user) {
        queryClient.setQueryData(queryKeys.account.terms(user.id), {
          acceptedCurrentTerms: true,
          acceptedVersion: CURRENT_TERMS_VERSION,
        });
      }
      // A new handoff: the next screen shows the sign-in splash with its own
      // timer rather than the one this sign-in started.
      markAuthTransition();
      router.replace(next);
    },
    onError: async (err: unknown) => {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : JSON.stringify(err);
      if (isRetryableAuthRecoveryError(err)) {
        toast.error(getWebAuthRecoveryMessage(err, "Couldn't save your agreement. Try again."));
        return;
      }
      const isStaleSession =
        msg.includes("JWT") ||
        msg.includes("expired") ||
        msg.includes("foreign key") ||
        msg.includes("not found");
      if (isStaleSession) {
        toast.error("Your session expired. Sign in again.");
        await settleWithRequestTimeout(signOutFromBrowser("local")).catch(() => {});
        window.location.href = "/login";
        return;
      }
      toast.error("Couldn't save your agreement. Try again.");
    },
    onSettled: () => {
      acceptingRef.current = false;
    },
  });

  function handleAccept() {
    if (acceptingRef.current) return;
    if (!user) {
      toast.error("Your session expired. Sign in again.");
      return;
    }
    acceptingRef.current = true;
    accept.mutate();
  }

  // Render a quiet shell while we figure out the auth/terms situation, the
  // redirect to next, or the redirect to /login. Avoids a flash of the card
  // for users who don't actually need to accept.
  const showCard =
    !authLoading &&
    !!user &&
    !termsLoading &&
    terms !== undefined &&
    terms.acceptedCurrentTerms === false;

  // The card ends the sign-in handoff.
  useEffect(() => {
    if (showCard) consumeAuthTransition();
  }, [showCard]);

  if (!showCard) {
    return authTransitionPending ? <AuthTransitionScreen phase="signing-in" /> : null;
  }

  return (
    <PageShell>
      <TermsAcceptanceCard
        onAccept={handleAccept}
        loading={accept.isPending}
        updated={terms.acceptedVersion !== null}
        onSignOut={() => void signOut()}
      />
    </PageShell>
  );
}
