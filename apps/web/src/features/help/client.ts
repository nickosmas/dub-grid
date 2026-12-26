import { queryOptions } from "@tanstack/react-query";
import type { AdminPermissions } from "@/types";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { HelpGroup } from "./types";

type Reader = Partial<AdminPermissions> & {
  orgId: string | null;
  role: string;
  isUserViewActive: boolean;
};

/** Changes with someone's access, so what they may read is asked for again. */
function accessKey(person: Reader): string {
  const granted = Object.entries(person)
    .filter(([name, value]) => name.startsWith("can") && value === true)
    .map(([name]) => name);
  return [person.isUserViewActive ? "user" : person.role, ...granted.sort()].join();
}

async function fetchHelp(orgId: string, asUser: boolean): Promise<HelpGroup[]> {
  const params = new URLSearchParams({ orgId, ...(asUser && { view: "user" }) });
  const response = await fetch(`/api/help?${params.toString()}`);
  const body = (await response.json().catch(() => null)) as {
    groups?: HelpGroup[];
    error?: string;
  } | null;
  if (!response.ok || !body?.groups) {
    throw new Error(formatClientErrorMessage(body?.error, "Help couldn't load. Try again."));
  }
  return body.groups;
}

export function helpQueryOptions(person: Reader) {
  const { orgId, isUserViewActive } = person;
  return queryOptions({
    queryKey: queryKeys.org.help(orgId ?? "", accessKey(person)),
    queryFn: () => fetchHelp(orgId!, isUserViewActive),
    enabled: Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}
