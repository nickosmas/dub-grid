import { acquireLocalDbLock } from "../../scripts/local-db-lock.mjs";

/**
 * Vitest global setup: a run that includes a local-database integration test
 * waits its turn on the shared stack. A watcher is skipped, since it would
 * hold the lock for as long as it stays open and starve every other run.
 *
 * @param {import("vitest/node").TestProject} project
 */
export default async function setup(project) {
  if (project.config.watch) return;
  // filenamePattern holds the CLI's file filters; it isn't in Vitest's public types.
  const filters = /** @type {{ filenamePattern?: string[] }} */ (project.vitest).filenamePattern;
  const { testFiles } = await project.globTestFiles(filters ?? []);
  if (!testFiles.some((file) => file.includes(".integration.test."))) return;
  return acquireLocalDbLock();
}
