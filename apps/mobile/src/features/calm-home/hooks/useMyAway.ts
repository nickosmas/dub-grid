import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getProfile } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";

/** Set while you're Away, with your return date when it's known. */
export function useMyAway({ enabled }: { enabled: boolean }): { returnDate: string | null } | null {
  return useMyAwayState({ enabled }).away;
}

/** `useMyAway`, saying too whether the return date is still on its way. */
export function useMyAwayState({ enabled }: { enabled: boolean }): {
  away: { returnDate: string | null } | null;
  pending: boolean;
} {
  const accessToken = useAccessToken();
  const isAway = useBootstrap(accessToken).data?.linkedEmployee?.status === "inactive";
  const profile = useQuery({
    queryKey: mobileQueryKeys.profile(accessToken),
    queryFn: ({ signal }) => getProfile(accessToken!, signal),
    enabled: enabled && isAway && Boolean(accessToken),
  });
  const returnDate = profile.data?.linkedEmployee?.awayUntil ?? null;
  const away = useMemo(() => (isAway ? { returnDate } : null), [isAway, returnDate]);
  const isOn = enabled && isAway && Boolean(accessToken);
  return { away, pending: isOn && profile.data === undefined && !profile.error };
}
