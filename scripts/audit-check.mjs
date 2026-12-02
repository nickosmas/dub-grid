/**
 * `npm audit` with an expiring allowlist.
 *
 * The plain `npm audit --audit-level=high` this replaces has one failure mode
 * that matters: when an advisory has no fixed version anywhere upstream, the
 * gate is red forever and the only ways out are bad ones — pin the level down
 * to `critical` and stop seeing highs at all, drop the job, or take npm's
 * suggested "fix" even when that is a major *downgrade* of a framework. Each of
 * those trades the whole gate away to silence one finding.
 *
 * So findings can be allowlisted individually, and each entry has to say why
 * and carry a date. Two rules keep the list from becoming the place advisories
 * go to be forgotten:
 *
 *   - Past its `reviewBy`, an entry stops suppressing and the build fails. An
 *     exception is a decision with a shelf life, not a permanent waiver.
 *   - An entry that matches nothing also fails. Once upstream ships a fix and
 *     the tree moves, the stale entry has to come out, so the list can never
 *     quietly suppress something it was never weighed against.
 *
 * Anything not on the list fails the build exactly as before.
 *
 * Usage:
 *   node scripts/audit-check.mjs                 # --audit-level=high
 *   node scripts/audit-check.mjs --level=critical
 */
import { execFileSync } from "node:child_process";

/**
 * Advisories that are known, weighed, and deliberately not blocking.
 *
 * `ids` are GHSA identifiers as they appear in the advisory URL. Keep `reason`
 * concrete — the next reader needs to re-make this call, not just read that
 * someone once made it.
 */
const ALLOWLIST = [
  {
    ids: ["GHSA-ghv9-86vm-4v8m"],
    package: "cross-spawn",
    reviewBy: "2026-12-09",
    reason:
      "Command injection when spawning a batch file on Windows. Every copy is 7.0.6 inside build " +
      "and developer tooling that spawns fixed commands: Expo CLI, autolinking, fingerprint and " +
      "image utilities, React Native's debugger shell, eslint, shadcn, and @snaplet/seed's execa. " +
      "None is in the mobile bundle or the web server, development runs on macOS and CI on Linux, " +
      "so the Windows-only path never executes. The fix, 7.1.0, was published 2026-11-28, inside " +
      "the 7-day hold every lock change resolves under (`--before`), and arrived with nine releases " +
      "across three majors in two days, which is the kind of publish the hold exists to let age. " +
      "Take 7.1.x on the ^7.0.6 ranges once it has cleared the hold, and remove this entry.",
  },
  {
    ids: [
      "GHSA-25mm-r35j-6hgm",
      "GHSA-mhqm-9wj8-w7r4",
      "GHSA-jmj2-9c5q-vw73",
      "GHSA-hqgx-p3r3-2cfg",
      "GHSA-gvrf-jx37-rjv5",
      "GHSA-6wwr-g865-f46r",
      "GHSA-4pf9-5fpx-xmr6",
      "GHSA-3wwj-8j6r-q339",
      "GHSA-98v3-7xjr-fg83",
      "GHSA-wpwg-r92p-fjjh",
      "GHSA-rgjp-p5j7-w36x",
      "GHSA-qv2w-fc3h-pm27",
      "GHSA-p96f-8xj2-g85p",
      "GHSA-mpg7-vg3p-wc3m",
      "GHSA-ffhw-4r4q-5cwv",
      "GHSA-7c32-79xj-j3jp",
      "GHSA-72fp-85cc-g945",
      "GHSA-ph3c-p786-j4rp",
    ],
    package: "tar (through giget)",
    reviewBy: "2027-01-15",
    reason:
      "Archive extraction flaws (path traversal, link and PAX handling, memory or CPU exhaustion) " +
      "in node-tar. The one copy is tar 7.5.22 under giget 1.2.5, under c12 1.11.2, under the " +
      "@snaplet/seed devDependency. c12 calls giget only to download a remote config layer when a " +
      "config `extends` a GitHub or URL source, and seed.config.ts extends nothing, so no archive is " +
      "ever extracted. Seventeen of the eighteen are fixed only in tar 8 (8.0.0 to 8.0.5, published " +
      "2026-11-28 to 2026-12-02, inside the 7-day hold), a major beyond the ^6.2.1 giget declares " +
      "and the ^7.5.22 override already lifts it to; 7.5.24 (2026-11-26, also inside the hold) " +
      "fixes only GHSA-ph3c-p786-j4rp. @snaplet/seed 0.98.0 (2024) is the newest release and still " +
      "on c12 1. Revisit once tar 8 has aged: check whether giget runs on it under an override.",
  },
  {
    ids: ["GHSA-qxc2-j82w-r537"],
    package: "@faker-js/faker",
    reviewBy: "2027-03-01",
    reason:
      "Arbitrary code execution through `faker.helpers.fake()`, which evaluates the template string " +
      "it is handed. Reachable only by passing attacker-controlled text to that one function, and " +
      "nothing here calls it: faker arrives as a transitive dependency of @snaplet/copycat, which " +
      "@snaplet/seed uses, and both are devDependencies that run only in the seed scripts " +
      "(`npm run seed`, `db:reset`) against templates we write ourselves. There is no fix to take: " +
      "the advisory covers <= 10.4.0, and @snaplet/copycat 6.0.0 (2025-01-14, still the newest on " +
      "2026-12-02) pins @faker-js/faker ^8.4.1, so the patched 10.5.0 sits two majors outside the " +
      "range copycat declares. Forcing it through an override would hand the seed tooling a data " +
      "generator API it was never built against. Revisit when copycat publishes on a patched faker.",
  },
  {
    ids: ["GHSA-vcc3-ghjq-m6fr", "GHSA-qr28-fpjm-wq7f"],
    package: "decode-uri-component",
    reviewBy: "2027-03-01",
    reason:
      "Malformed percent-encoded input decodes in exponential or quadratic time. decode-uri-component " +
      "0.2.2 ships in the mobile app under query-string 7, through expo-router and React " +
      "Navigation, where it parses the app's own deep links: the trigger is a crafted link opened " +
      "on the user's own device, and the worst case is a stalled app on that device. The fixes " +
      "are 0.4.2 and 0.5.1, which are ESM-only, while query-string 7 requires it as CommonJS, so " +
      "an override would break link parsing. Re-checked 2026-12-02: the newest SDK 57 expo-router " +
      "(57.0.32) still requires query-string ^7.1.3, and 7.1.3 is the last 7.x; expo-router 58 " +
      "drops query-string but needs the Expo SDK upgrade. Revisit with that upgrade (F-124).",
  },
  {
    ids: ["GHSA-g3hv-75wg-m249", "GHSA-c859-jr93-m5j4"],
    package: "minimatch (under @snaplet/seed)",
    reviewBy: "2027-03-01",
    reason:
      "A minimatch denial of service through globparts amplification, and `minimatch.escape()` " +
      "output that can match more or less than its literal input. The copy that reaches a high " +
      "finding is minimatch 9.0.9 under multimatch 7 in the @snaplet/seed devDependency, which " +
      "matches table names against patterns we write in the seed scripts; it is not in the mobile " +
      "bundle or the web server. The fixes are minimatch 11.0.1 and 11.0.8, two majors outside the " +
      "^9 range multimatch 7 declares, and @snaplet/seed 0.98.0 is still the newest release. The " +
      "Expo tooling copies are moderate and below this gate. (The deepmerge advisory this entry " +
      "used to carry is gone from the tree.) Revisit with a seed tool replacement or a new seed.",
  },
  {
    ids: ["GHSA-mrhx-c7xc-m3w5"],
    package: "zod",
    reviewBy: "2027-01-15",
    reason:
      "Validating an oversized collection against a constrained schema can exhaust memory. The web " +
      "routes and @dubgrid/contracts are on zod 4.6.7 (F-189), and the zod 4 copies under " +
      "eslint-plugin-react-hooks, shadcn and its MCP server are on fixed releases, so nothing that " +
      "validates production input is affected. What is left is zod 3.25.76, which has no fixed " +
      "3.x release, in two tools that validate their own config on a developer machine or in CI, " +
      "never request input: @snaplet/seed (0.98 still requires ^3.23.5) and @expo/cli 57.0.32. " +
      "@expo/cli 57.0.35 drops zod and arrives with expo 57.0.34 (2026-11-23), but that SDK 57 " +
      "patch also moves expo-modules-core and other native modules, so it belongs in an Expo patch " +
      "update with a native rebuild, not in an audit fix. Revisit after that update lands.",
  },
];

/** Every GHSA id in `via`, following the chains npm nests inside each other. */
function collectAdvisoryIds(name, vulnerabilities, seen = new Set()) {
  if (seen.has(name)) return [];
  seen.add(name);

  const found = [];
  for (const via of vulnerabilities[name]?.via ?? []) {
    // A string `via` names another vulnerable package; an object is the
    // advisory itself, and only that carries the URL the id lives in.
    if (typeof via === "string") {
      found.push(...collectAdvisoryIds(via, vulnerabilities, seen));
      continue;
    }
    const id = /(?<ghsa>GHSA-[0-9a-z-]+)/i.exec(via.url ?? "")?.groups?.ghsa;
    found.push(id ?? `${via.source ?? "unknown"}:${via.title ?? via.name ?? "unknown"}`);
  }
  return found;
}

function runAudit() {
  let payload;
  try {
    // Exits non-zero whenever it finds anything, so the throw is the normal
    // path and the payload is on the error.
    payload = JSON.parse(execFileSync("npm", ["audit", "--json"], { encoding: "utf8" }));
  } catch (error) {
    if (!error.stdout) throw error;
    payload = JSON.parse(error.stdout);
  }

  // A registry 503 exits non-zero and prints JSON too, but an error body rather
  // than a report. It parses cleanly and carries no vulnerabilities, so without
  // this check it reads as a spotless tree: every allowlist entry matches
  // nothing and the gate tells you to delete advisories it never looked at. A
  // report always carries `metadata`, so its absence is the reliable signal.
  if (!payload.metadata) {
    const reason = payload.error?.summary ?? payload.error?.code ?? "no report in the response";
    throw new Error(reason);
  }
  return payload;
}

const SEVERITY_ORDER = ["info", "low", "moderate", "high", "critical"];

function main(argv) {
  const level = argv.find((arg) => arg.startsWith("--level="))?.slice("--level=".length) ?? "high";
  const threshold = SEVERITY_ORDER.indexOf(level);
  if (threshold < 0) {
    console.error(`Unknown --level=${level}. Expected one of: ${SEVERITY_ORDER.join(", ")}`);
    return 1;
  }

  const today = new Date().toISOString().slice(0, 10);
  const allowedIds = new Map();
  for (const entry of ALLOWLIST) {
    for (const id of entry.ids) allowedIds.set(id, entry);
  }

  let report;
  try {
    report = runAudit();
  } catch (error) {
    console.error(`\n✗ npm audit did not return a report: ${error.message}`);
    console.error(
      "  The gate could not read the tree, so it cannot clear it. Re-run, and if the\n" +
        "  registry keeps failing, leave this red rather than acting on an empty result.",
    );
    return 1;
  }

  const { vulnerabilities = {} } = report;
  const blocking = [];
  const suppressed = [];
  const matchedEntries = new Set();

  for (const [name, vulnerability] of Object.entries(vulnerabilities)) {
    if (SEVERITY_ORDER.indexOf(vulnerability.severity) < threshold) continue;

    const ids = [...new Set(collectAdvisoryIds(name, vulnerabilities))];
    // Allowlisted only when EVERY advisory behind it is. A package that also
    // carries an unreviewed advisory still blocks, which is the whole point of
    // resolving the chain rather than matching on package names.
    const entries = ids.map((id) => allowedIds.get(id));
    const expired = entries.filter((entry) => entry && entry.reviewBy < today);

    if (ids.length > 0 && entries.every(Boolean) && expired.length === 0) {
      for (const entry of entries) matchedEntries.add(entry);
      suppressed.push({ name, severity: vulnerability.severity, ids });
      continue;
    }

    for (const entry of expired) matchedEntries.add(entry);
    blocking.push({
      name,
      severity: vulnerability.severity,
      ids,
      expired: expired.length > 0 ? expired : null,
    });
  }

  for (const item of suppressed) {
    const entry = allowedIds.get(item.ids[0]);
    console.log(`  allowlisted  ${item.name} (${item.severity}) — review by ${entry.reviewBy}`);
  }

  const stale = ALLOWLIST.filter((entry) => !matchedEntries.has(entry));
  for (const entry of stale) {
    console.error(
      `\n✗ Allowlist entry for ${entry.package} (${entry.ids.join(", ")}) matches nothing.` +
        `\n  The advisory is gone from the tree — delete the entry from scripts/audit-check.mjs.`,
    );
  }

  for (const item of blocking) {
    if (item.expired) {
      console.error(
        `\n✗ ${item.name} (${item.severity}) — allowlist entry expired on ${item.expired[0].reviewBy}.` +
          `\n  Re-check whether a fix exists now. If it still doesn't, extend reviewBy deliberately.`,
      );
    } else {
      console.error(
        `\n✗ ${item.name} (${item.severity}) — ${item.ids.join(", ") || "no advisory id"}`,
      );
    }
  }

  if (blocking.length === 0 && stale.length === 0) {
    console.log(
      `\nnpm audit: no unreviewed vulnerabilities at ${level} or above` +
        (suppressed.length ? ` (${suppressed.length} allowlisted)` : ""),
    );
    return 0;
  }

  console.error(
    `\nAudit FAILED: ${blocking.length} unreviewed at ${level}+, ${stale.length} stale allowlist entr${stale.length === 1 ? "y" : "ies"}.\n` +
      `Run \`npm audit\` for the full report.\n`,
  );
  return 1;
}

process.exit(main(process.argv.slice(2)));
