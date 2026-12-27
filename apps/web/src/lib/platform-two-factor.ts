import type { PlatformAccess } from "@dubgrid/authz";
import { serverEnv } from "@/lib/env.server";

/**
 * Whether someone on the DubGrid team still has to set up two-factor before
 * the portal answers them. It holds on every deployed version, previews
 * included; a local or test server has seeded accounts without it.
 * `mfa_enrolled` is stamped on each token from the live factors (037), and
 * setting two-factor up issues a new token.
 */
export function teamMustEnrollTwoFactor(
  access: PlatformAccess,
  claims: { mfa_enrolled?: unknown },
): boolean {
  const environment = serverEnv?.VERCEL_ENV;
  const deployed = Boolean(environment) && environment !== "development";
  return deployed && access.length > 0 && claims.mfa_enrolled !== true;
}
