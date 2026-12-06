import type { ScheduleChangesResponse } from "@dubgrid/contracts";
import { newestScheduleChangeAt } from "@dubgrid/schedule-core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { getScheduleChanges, markScheduleChangesSeen } from "../../../shared/lib/api";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";

/**
 * Your days whose change was published since you last looked (item 62), and
 * a way to mark what you were shown as seen. Marking clears the Home line at
 * once; the server keeps it cleared on every device.
 */
export function useScheduleChanges() {
  const accessToken = useAccessToken();
  const bootstrap = useBootstrap(accessToken).data;
  const queryClient = useQueryClient();
  const queryKey = mobileQueryKeys.scheduleChanges(accessToken);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => getScheduleChanges(accessToken!, signal),
    enabled: Boolean(accessToken) && Boolean(bootstrap?.linkedEmployee),
  });
  const mutation = useMutation({
    mutationFn: (through: string) => markScheduleChangesSeen(accessToken!, through),
    onMutate: (through) => {
      queryClient.setQueryData<ScheduleChangesResponse>(queryKey, (current) =>
        current ? { seenAt: through, entries: [] } : current,
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const entries = query.data?.entries ?? [];
  const { mutate } = mutation;

  const markSeen = useCallback(
    (shown: ScheduleChangesResponse["entries"]) => {
      const through = newestScheduleChangeAt(shown);
      if (through) mutate(through);
    },
    [mutate],
  );

  return { entries, markSeen, timeZone: bootstrap?.currentOrg?.timezone ?? null };
}
