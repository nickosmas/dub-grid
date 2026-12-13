/**
 * The links the app opens in place of the browser. The web's
 * apple-app-site-association and the Android intent filter claim the same
 * two paths on www.dubgrid.com; the app's own scheme reaches them too, which
 * is how a simulator is pointed at them before the web is deployed.
 */

export const APP_LINK_HOSTS = ["www.dubgrid.com"] as const;
export const APP_SCHEME = "dubgridmobile";

export type IncomingLink =
  | { kind: "invite"; token: string; email: string | null }
  | { kind: "recovery"; tokenHash: string }
  /** A DubGrid page the app doesn't have: it belongs in the browser. */
  | { kind: "web"; url: string }
  | { kind: "other" };

const URL_PATTERN = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?/i;

function parseQuery(query: string | undefined): Map<string, string> {
  const params = new Map<string, string>();
  for (const pair of (query ?? "").split("&")) {
    if (!pair) continue;
    const [rawKey, ...rest] = pair.split("=");
    try {
      const key = decodeURIComponent(rawKey.replace(/\+/g, " "));
      const value = decodeURIComponent(rest.join("=").replace(/\+/g, " "));
      if (!params.has(key)) params.set(key, value);
    } catch {
      // A malformed escape leaves that one parameter out.
    }
  }
  return params;
}

function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function parseIncomingLink(raw: string): IncomingLink {
  const match = URL_PATTERN.exec(raw.trim());
  if (!match) return { kind: "other" };
  const [, scheme, authority, rest, query] = match;
  const host = authority.toLowerCase();
  const lowerScheme = scheme.toLowerCase();

  let path: string;
  if (lowerScheme === "https" && (APP_LINK_HOSTS as readonly string[]).includes(host)) {
    path = normalizePath(rest);
  } else if (lowerScheme === APP_SCHEME) {
    // dubgridmobile://accept-invite?... puts the first segment in the host.
    path = normalizePath(`${host}${rest}`);
  } else {
    return { kind: "other" };
  }

  const params = parseQuery(query);
  if (path === "/accept-invite") {
    const token = params.get("token")?.trim();
    if (token) return { kind: "invite", token, email: params.get("email")?.trim() || null };
  }
  if (path === "/auth/verify" && params.get("type") === "recovery") {
    const tokenHash = params.get("token_hash")?.trim();
    if (tokenHash) return { kind: "recovery", tokenHash };
  }
  return lowerScheme === "https" ? { kind: "web", url: raw.trim() } : { kind: "other" };
}

/** The app route a link opens, or null when it opens no route of its own. */
export function routeForIncomingLink(link: IncomingLink): string | null {
  switch (link.kind) {
    case "invite": {
      const email = link.email ? `&email=${encodeURIComponent(link.email)}` : "";
      return `/invite?token=${encodeURIComponent(link.token)}${email}`;
    }
    case "recovery":
      return `/reset-password?tokenHash=${encodeURIComponent(link.tokenHash)}`;
    default:
      return null;
  }
}
