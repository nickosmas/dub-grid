"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import { buildSubdomainHost, isApexHost, parseHost } from "@/lib/subdomain";

/**
 * Sends a signed-in visitor to their schedule. Everyone else, crawlers
 * included, gets the prerendered page at once: with no Supabase cookie nothing
 * runs, and the auth SDK is imported only when there is one.
 */
export function LandingSessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  // Starts true so the prerendered HTML carries the page and not a spinner.
  const [ready, setReady] = useState(true);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("signin") === "1") {
      router.replace("/login");
      return;
    }

    // Matches the plain and the chunked cookie names @supabase/ssr writes.
    if (!/(^|;\s*)sb-[^=;]*auth-token(\.\d+)?=/.test(document.cookie)) return;

    // Cover the redirect rather than flash marketing at an existing customer.
    setReady(false);

    let cancelled = false;
    const checkSession = async () => {
      try {
        const { getVerifiedBrowserAuthUser, fetchAccountIdentity } =
          await import("@/features/account/client");
        const user = await getVerifiedBrowserAuthUser();
        if (cancelled) return;
        if (!user) {
          setReady(true);
          return;
        }
        const parsed = parseHost(window.location.host);
        if (isApexHost(parsed)) {
          const identity = await fetchAccountIdentity();
          if (identity.orgSlug) {
            const host = buildSubdomainHost(identity.orgSlug, parsed);
            window.location.replace(`${window.location.protocol}//${host}/schedule`);
            return;
          }
        }
        window.location.replace("/dashboard");
      } catch {
        if (!cancelled) setReady(true);
      }
    };

    // A stale cookie must not strand a visitor on the spinner.
    const timeout = setTimeout(() => setReady(true), 5000);
    checkSession().finally(() => clearTimeout(timeout));
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [router]);

  return ready ? children : <BrandLoadingScreen animation="breathe" />;
}
