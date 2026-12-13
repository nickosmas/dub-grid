import * as WebBrowser from "expo-web-browser";
import { parseIncomingLink, routeForIncomingLink } from "../src/features/links/lib/incoming-link";

/**
 * Rewrites a link the system hands the app into one of its routes. Anything
 * that isn't a DubGrid link passes through untouched; a DubGrid page the app
 * doesn't have opens in the browser and leaves the app where it was.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    const link = parseIncomingLink(path);
    if (link.kind === "web") {
      void WebBrowser.openBrowserAsync(link.url).catch(() => undefined);
      return initial ? "/" : null;
    }
    return routeForIncomingLink(link) ?? path;
  } catch {
    return initial ? "/" : null;
  }
}
