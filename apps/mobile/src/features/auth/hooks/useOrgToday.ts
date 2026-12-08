import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { useAccessToken } from "./useAccessToken";
import { useBootstrap } from "./useBootstrap";

/** Today in the organization's timezone, as the server and the web decide it. */
export function useOrgToday(): string {
  const accessToken = useAccessToken();
  const timeZone = useBootstrap(accessToken).data?.currentOrg?.timezone ?? null;
  return getIsoDateInTimeZone(new Date(), timeZone);
}
