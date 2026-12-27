"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import {
  getOrganizationBootstrapQueryPolicy,
  type OrganizationBootstrap,
} from "@/features/organization/client/api";
import { queryKeys } from "@/lib/query-keys";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import { Banner } from "@/components/ui/Banner";
import { TruncatedText } from "@/components/gridmaster/TruncatedText";
import { FlaskConical } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { changeSandbox } from "@/features/test-sandbox/client";
import { setUserViewActive } from "@/hooks";
import { isSampleOrganization } from "@/hooks/useIsInSandbox";
import { SANDBOX_ENDED_NOTICE_COOKIE } from "@/lib/sandbox-cookie";

/**
 * True once, when the server just ended this tab's sandbox from elsewhere
 * (another window started one, a new sign-in, the cleanup job) and left its
 * short-lived note. Reading it removes it, so the notice is never repeated.
 */
function takeSandboxEndedNotice(): boolean {
  if (typeof document === "undefined") return false;
  const present = document.cookie
    .split(/;\s*/)
    .some((part) => part.startsWith(`${SANDBOX_ENDED_NOTICE_COOKIE}=`));
  if (present) {
    document.cookie = `${SANDBOX_ENDED_NOTICE_COOKIE}=; path=/; max-age=0`;
  }
  return present;
}

/**
 * Rendered by AppShell above the header, not inside it: the header is withheld
 * while a billing or setup lock is loading or applies, and a banner that
 * shares its fate left a sandboxed person with no sign they were in one and no
 * way out.
 */
export default function SandboxBanner() {
  const { user } = useAuth();
  const bootstrapQuery = useQuery<OrganizationBootstrap>({
    queryKey: queryKeys.org.bootstrap(),
    ...getOrganizationBootstrapQueryPolicy(),
    enabled: Boolean(user),
  });
  const [pendingAction, setPendingAction] = useState<"exit" | "reset" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Without this the person was simply back in their organization with no word
  // on where the sandbox went. User view goes too: it was switched on inside a
  // sandbox that no longer exists.
  useEffect(() => {
    if (!takeSandboxEndedNotice()) return;
    setUserViewActive(false);
    toast.info("Practice Mode has ended, so you're back in your organization.", {
      description:
        "This happens when you start Practice Mode or sign in somewhere else. Your practice changes were discarded.",
    });
  }, []);

  const org = bootstrapQuery.data?.org ?? null;
  if (!org || org.workspaceKind !== "sandbox") return null;

  const isSample = isSampleOrganization(org);
  const words = isSample
    ? {
        label: "Sample organization",
        text: "This is a sample organization. It contains no customer data.",
        reset: "Reset",
        resetting: "Resetting your sample organization",
        exit: "Back to portal",
        exiting: "Back to portal",
      }
    : {
        label: "You're in Practice Mode",
        text: "You\u2019re in Practice Mode. Nothing here affects your real schedule.",
        reset: "Reset Practice Mode",
        resetting: "Resetting Practice Mode",
        exit: "Exit Practice Mode",
        exiting: "Exiting Practice Mode",
      };

  function leave() {
    if (!isSample) return run("exit");
    // Opening the portal leaves the sample and keeps it as it is.
    setPendingAction("exit");
    window.location.assign("/gridmaster");
  }

  async function run(action: "exit" | "reset") {
    setPendingAction(action);
    setError(null);
    const problem = await changeSandbox(action);
    if (!problem) return;
    setError(problem);
    setPendingAction(null);
  }

  return (
    <>
      {pendingAction ? (
        <BrandLoadingScreen
          animation="climb"
          revealAfterMs={0}
          label={pendingAction === "exit" ? words.exiting : words.resetting}
        />
      ) : null}
      <Banner
        tone="danger"
        layout="bar"
        icon={FlaskConical}
        role="status"
        aria-label={words.label}
        className="flex-wrap"
        action={
          <div className="flex items-center gap-2">
            {error ? <span>{error}</span> : null}
            <Button
              type="button"
              onClick={() => run("reset")}
              disabled={pendingAction != null}
              className="dg-btn dg-btn-secondary dg-btn-sm"
              title={
                isSample
                  ? "Discard your changes and restore the original data."
                  : "Discard your changes here and start over."
              }
            >
              <ButtonLoading loading={pendingAction === "reset"}>{words.reset}</ButtonLoading>
            </Button>
            <Button
              type="button"
              onClick={leave}
              disabled={pendingAction != null}
              className="dg-btn dg-btn-secondary dg-btn-sm"
            >
              <ButtonLoading loading={pendingAction === "exit"}>{words.exit}</ButtonLoading>
            </Button>
          </div>
        }
      >
        {isSample ? (
          <span>{words.text}</span>
        ) : (
          <TruncatedText text={words.text} style={{ minWidth: 0 }} />
        )}
      </Banner>
    </>
  );
}
