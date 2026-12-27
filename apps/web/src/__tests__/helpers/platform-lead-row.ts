/** What `platform_leads` holds for a faked account, from its fixture's role. */
export function leadRow(
  profile: object | null | undefined,
): { role: "owner" | "administrator" } | null {
  const { platform_role, is_platform_owner } = (profile ?? {}) as Record<string, unknown>;
  if (platform_role !== "gridmaster") return null;
  return { role: is_platform_owner === true ? "owner" : "administrator" };
}
