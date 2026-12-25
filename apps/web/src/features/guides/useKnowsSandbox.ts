import { useQuery } from "@tanstack/react-query";
import { fetchOnboardingStatus } from "@/features/onboarding/client/api";

/** Whether this person has opened a sandbox before, so it needs no introduction. */
export function useKnowsSandbox(orgId: string | null, enabled: boolean) {
  const { data, isLoading } = useQuery({
    queryKey: ["guides-seen", orgId],
    queryFn: () => fetchOnboardingStatus(orgId!),
    enabled: enabled && orgId !== null,
    // Someone is waiting on this; without an answer they get the introduction.
    retry: false,
    select: (status) => Boolean(status.tooltipToursCompleted.sandbox),
  });
  return { knowsSandbox: data ?? false, isLoading };
}
