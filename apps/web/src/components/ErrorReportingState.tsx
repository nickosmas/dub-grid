import { isFeatureEnabled } from "@/lib/feature-flags";

/** Tells the browser's error reporting to stay off; nothing while it is on. */
export default async function ErrorReportingState() {
  if (await isFeatureEnabled("sentry")) return null;
  return <meta name="dg-error-reporting" content="off" />;
}
