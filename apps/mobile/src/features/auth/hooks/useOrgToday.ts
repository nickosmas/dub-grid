import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { useAccessToken } from "./useAccessToken";
import { useBootstrap } from "./useBootstrap";

/** Today in the organization's timezone, as the server and the web decide it. */
export function useOrgToday(): string {
  const accessToken = useAccessToken();
  const timeZone = useBootstrap(accessToken).data?.currentOrg?.timezone ?? null;
  return getIsoDateInTimeZone(useRealtimeNow(), timeZone);
}
