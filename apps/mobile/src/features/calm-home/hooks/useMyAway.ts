import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getProfile } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";

/** Set while you're Away, with your return date when it's known. */
export function useMyAway({ enabled }: { enabled: boolean }): { returnDate: string | null } | null {
  const accessToken = useAccessToken();
  const isAway = useBootstrap(accessToken).data?.linkedEmployee?.status === "inactive";
  const profile = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: enabled && isAway && Boolean(accessToken),
  });
  const returnDate = profile.data?.linkedEmployee?.awayUntil ?? null;
  return useMemo(() => (isAway ? { returnDate } : null), [isAway, returnDate]);
}
