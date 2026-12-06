import { useQuery } from "@tanstack/react-query";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { getNeedsYouCount } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";

/**
 * Work waiting on you, for the Home tab badge (item 63d): the same count as
 * beside Dashboard on the web. Its key sits under the request list's, so the
 * realtime refresh of requests, the schedule and staff keeps it current.
 */
export function useNeedsYouCount(): number {
  const accessToken = useAccessToken();
  const { data } = useQuery({
    queryKey: mobileQueryKeys.needsYou(accessToken),
    queryFn: ({ signal }) => getNeedsYouCount(accessToken!, signal),
    enabled: Boolean(accessToken),
    staleTime: 30_000,
  });
  return data?.count ?? 0;
}
