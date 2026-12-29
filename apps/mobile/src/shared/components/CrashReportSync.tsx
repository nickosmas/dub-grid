import { useEffect } from "react";
import { useBootstrap } from "../../features/auth/hooks/useBootstrap";
import { getOrgIdFromAccessToken, getUserIdFromAccessToken } from "../lib/access-token";
import { setCrashReportsAllowed, setCrashReportUser } from "../lib/crash-reports";
import { useSessionState } from "../providers/AuthSessionProvider";

/** Keeps crash reports on the signed-in account, and off while Gridmaster has them off. */
export function CrashReportSync() {
  const { session } = useSessionState();
  const accessToken = session?.access_token ?? null;
  const userId = getUserIdFromAccessToken(accessToken);
  const orgId = getOrgIdFromAccessToken(accessToken);
  const bootstrap = useBootstrap(accessToken).data;
  const allowed = bootstrap ? bootstrap.errorReportingEnabled !== false : null;

  useEffect(() => {
    setCrashReportUser(userId, orgId);
  }, [orgId, userId]);

  useEffect(() => {
    if (allowed !== null) void setCrashReportsAllowed(allowed).catch(() => undefined);
  }, [allowed]);

  return null;
}
