"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import { Banner, BannerDismissButton } from "@/components/ui/Banner";
import type { ShownMessage } from "@/features/gridmaster/messages";
import { useIsInSandbox, usePermissions } from "@/hooks";
import { useDismissibleBanner } from "@/hooks/useDismissibleBanner";
import { queryKeys } from "@/lib/query-keys";

const FRESH_FOR = 5 * 60_000;

async function fetchShownMessages(signal: AbortSignal): Promise<ShownMessage[]> {
  const response = await fetch("/api/platform-messages", { signal });
  if (!response.ok) throw new Error("Couldn't load messages.");
  return ((await response.json()) as { messages: ShownMessage[] }).messages;
}

function MessageStrip({ message }: { message: ShownMessage }) {
  const { isDismissed, dismiss } = useDismissibleBanner(`message_${message.id}`);
  if (isDismissed) return null;
  return (
    <Banner
      tone="info"
      icon="message"
      layout="strip"
      role="status"
      className="no-print"
      action={<BannerDismissButton onClick={dismiss} />}
    >
      {message.body}
    </Banner>
  );
}

/** What DubGrid is telling this organization, under the header until it ends or is closed. */
export default function PlatformMessages() {
  const { user } = useAuth();
  const { isLoading, isUserViewActive, orgId } = usePermissions();
  const inSandbox = useIsInSandbox();
  // Neither the test sandbox nor View as a User is the real app being used.
  const real = !isLoading && !inSandbox && !isUserViewActive;
  const { data } = useQuery({
    queryKey: queryKeys.platformMessages(orgId),
    queryFn: ({ signal }) => fetchShownMessages(signal),
    enabled: Boolean(user && orgId) && real,
    staleTime: FRESH_FOR,
    refetchInterval: FRESH_FOR,
  });
  if (!real) return null;
  return data?.map((message) => <MessageStrip key={message.id} message={message} />) ?? null;
}
