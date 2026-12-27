"use client";

import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { Banner } from "@/components/ui/Banner";
import { endOrganizationView } from "@/features/gridmaster/client";
import { markAuthTransition } from "@/lib/auth-transition";
import { formatOrganizationRoleLabel } from "@/lib/client-facing";
import {
  ORGANIZATION_VIEW_REFRESH_MS,
  readOrganizationViewCookie,
  type OrganizationViewCookie,
} from "@/lib/organization-view-cookie";

/** Back to the portal with nothing of the organization left behind (F-73's order). */
function leaveView(queryClient: QueryClient) {
  markAuthTransition();
  queryClient.clear();
  window.location.replace("/dashboard");
}

function minutesLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60_000));
}

export default function OrganizationViewBanner() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<OrganizationViewCookie | null>(null);
  const [minutes, setMinutes] = useState(0);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    let opened = false;
    function check() {
      const current = readOrganizationViewCookie();
      // The cookie outlives the view, so its time is checked too.
      const ended = !current || Date.parse(current.expiresAt) <= Date.now();
      if (ended && (current || opened)) {
        clearInterval(interval);
        leaveView(queryClient);
        return;
      }
      opened = opened || current !== null;
      setView(current);
      if (current) setMinutes(minutesLeft(current.expiresAt));
    }
    const interval = setInterval(check, 2_000);
    check();
    return () => clearInterval(interval);
  }, [queryClient]);

  // No live changes reach a view, so what's on screen is read again instead.
  const viewing = view !== null;
  useEffect(() => {
    if (!viewing) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void queryClient.invalidateQueries({}, { cancelRefetch: false });
    }, ORGANIZATION_VIEW_REFRESH_MS);
    return () => clearInterval(timer);
  }, [queryClient, viewing]);

  async function end() {
    setEnding(true);
    try {
      await endOrganizationView();
      leaveView(queryClient);
    } catch {
      // The portal's address ends the view on the way in, so this still leaves it.
      markAuthTransition();
      queryClient.clear();
      window.location.replace("/gridmaster");
    }
  }

  if (!view) return null;
  const role = formatOrganizationRoleLabel(view.role);
  return (
    <Banner
      icon={Eye}
      layout="bar"
      tone="info"
      action={
        <span className="flex items-center gap-3">
          <span className="dg-tabular-nums hidden whitespace-nowrap sm:inline">
            {minutes} min left
          </span>
          <Button onClick={end} disabled={ending} className="dg-btn dg-btn-secondary dg-btn-sm">
            <ButtonLoading loading={ending}>End session</ButtonLoading>
          </Button>
        </span>
      }
    >
      <span>
        View only: <strong>{view.organizationName}</strong> as{" "}
        {view.personName ? `${view.personName} (${role})` : role}.
        <span className="dg-tabular-nums sm:hidden"> {minutes} min left.</span>
      </span>
    </Banner>
  );
}
