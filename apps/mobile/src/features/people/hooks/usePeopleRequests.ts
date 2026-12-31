import { useQuery } from "@tanstack/react-query";
import type { MobileProfileChangeRequest } from "@dubgrid/contracts";
import { peopleRequestSettledAt } from "@dubgrid/domain";
import { useMemo } from "react";
import { getAdminProfileChangeRequests } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";

const NONE: MobileProfileChangeRequest[] = [];
const NOTHING: { id: number; name: string }[] = [];
const at = (value: string) => Date.parse(value);

/**
 * Account requests for someone who answers them: what waits, the longest
 * waiting first, and what was answered, the latest first. The server leaves
 * account deletions out for anyone who can't decide them.
 */
export function usePeopleRequests({ past: wantsPast }: { past: boolean }) {
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const enabled = Boolean(accessToken) && Boolean(bootstrap?.permissions.canManageEmployees);
  const waitingQuery = useQuery({
    queryKey: mobileQueryKeys.adminProfileChangeRequests(accessToken),
    queryFn: ({ signal }) => getAdminProfileChangeRequests(accessToken!, signal),
    enabled,
  });
  const pastQuery = useQuery({
    queryKey: mobileQueryKeys.pastAdminProfileChangeRequests(accessToken),
    queryFn: ({ signal }) => getAdminProfileChangeRequests(accessToken!, signal, "past"),
    enabled: enabled && wantsPast,
  });
  const waiting = useMemo(
    () =>
      [...(waitingQuery.data?.requests ?? NONE)].sort((a, b) => at(a.createdAt) - at(b.createdAt)),
    [waitingQuery.data],
  );
  const past = useMemo(
    () =>
      [...(pastQuery.data?.requests ?? NONE)].sort(
        (a, b) => at(peopleRequestSettledAt(b)) - at(peopleRequestSettledAt(a)),
      ),
    [pastQuery.data],
  );
  return {
    waiting,
    past,
    waitingQuery,
    pastQuery,
    viewerUserId: bootstrap?.user?.id ?? null,
    timeZone: bootstrap?.currentOrg?.timezone ?? null,
    references: {
      certifications: bootstrap?.certifications ?? NOTHING,
      focusAreas: bootstrap?.focusAreas ?? NOTHING,
      roles: bootstrap?.roles ?? NOTHING,
      departments: bootstrap?.departments ?? NOTHING,
    },
  };
}
