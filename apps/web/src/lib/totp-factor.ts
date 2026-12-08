/** The account's verified authenticator, from the user the login route returned. */
export function verifiedTotpFactorId(
  user: { factors?: Array<{ id: string; factor_type: string; status: string }> | null } | null,
): string | null {
  return (
    user?.factors?.find((factor) => factor.factor_type === "totp" && factor.status === "verified")
      ?.id ?? null
  );
}
