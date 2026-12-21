#!/usr/bin/env node
// Integration tests share one seeded database. A query that takes its first row
// with LIMIT 1 and no ORDER BY gets whichever row Postgres happens to return,
// and that can change from one run to the next. In the week to 10 December 2026
// four suites failed CI this way (migrations 157, 160, 164 and 168): the same
// commit passed on push and failed on its pull request.
//
// This check fails when an integration test file holds more such queries than
// the baseline allows, so new ones are caught while the existing ones are fixed
// one at a time. Lower a file's count in the baseline when you fix one, or run
// with --write-baseline to rewrite it from the current files.
//
// A query is fine when it orders its rows (ORDER BY at the same level as the
// LIMIT), when any row answers it (inside EXISTS, or SELECT 1 FROM ...), or when
// it carries the SQL comment `-- one row` because its WHERE clause can only
// match one row.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TEST_ROOT = "apps/web/src/__tests__";
const BASELINE = "scripts/integration-row-order-baseline.json";
const TEST_FILE = /\.integration\.test\.tsx?$/;

/** The text of every string and template literal in a JS or TS source file. */
export function stringLiterals(source) {
  const literals = [];
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const next = source[i + 1];
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      i = end === -1 ? source.length : end + 1;
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
    } else if (char === '"' || char === "'" || char === "`") {
      let j = i + 1;
      let text = "";
      while (j < source.length && source[j] !== char) {
        if (source[j] === "\\") {
          text += source.slice(j, j + 2);
          j += 2;
        } else {
          text += source[j];
          j += 1;
        }
      }
      literals.push(text);
      i = j + 1;
    } else {
      i += 1;
    }
  }
  return literals;
}

/**
 * Where each `LIMIT 1` in a piece of SQL takes a row in no set order: it has no
 * ORDER BY at its own level, any row would not do, and it is not marked as
 * matching one row.
 */
export function unorderedLimits(sql) {
  const found = [];
  const limit = /\bLIMIT\s+1\b/gi;
  let match;
  while ((match = limit.exec(sql)) !== null) {
    let depth = 0;
    let start = 0;
    let sameLevel = "";
    for (let j = match.index - 1; j >= 0; j -= 1) {
      const char = sql[j];
      if (char === ")") {
        depth += 1;
      } else if (char === "(") {
        if (depth === 0) {
          start = j + 1;
          break;
        }
        depth -= 1;
      } else if (depth === 0) {
        sameLevel = char + sameLevel;
      }
    }
    const lineEnd = sql.indexOf("\n", match.index);
    const query = sql.slice(start, lineEnd === -1 ? sql.length : lineEnd);
    const insideExists = start > 0 && /\bEXISTS\s*$/i.test(sql.slice(0, start - 1));
    const onlyAsksForAny = /^\s*SELECT\s+1\s+FROM\b/i.test(sameLevel);
    const ordered = /\bORDER\s+BY\b/i.test(sameLevel);
    const marked = /--\s*one row\b/i.test(query);
    if (!ordered && !insideExists && !onlyAsksForAny && !marked) {
      found.push(match.index);
    }
  }
  return found;
}

/** How many unordered `LIMIT 1` queries each integration test file holds. */
export function countByFile(root = repoRoot) {
  const counts = {};
  const directory = path.join(root, TEST_ROOT);
  for (const name of readdirSync(directory).sort()) {
    if (!TEST_FILE.test(name)) {
      continue;
    }
    const source = readFileSync(path.join(directory, name), "utf8");
    let count = 0;
    for (const literal of stringLiterals(source)) {
      count += unorderedLimits(literal).length;
    }
    if (count > 0) {
      counts[`${TEST_ROOT}/${name}`] = count;
    }
  }
  return counts;
}

/** Files above the baseline, and files below it whose count can come down. */
export function compare(counts, baseline) {
  const over = [];
  const under = [];
  for (const [file, count] of Object.entries(counts)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) {
      over.push({ file, count, allowed });
    }
  }
  for (const [file, allowed] of Object.entries(baseline)) {
    const count = counts[file] ?? 0;
    if (count < allowed) {
      under.push({ file, count, allowed });
    }
  }
  return { over, under };
}

function main() {
  const counts = countByFile();
  const baselinePath = path.join(repoRoot, BASELINE);
  if (process.argv.includes("--write-baseline")) {
    writeFileSync(baselinePath, `${JSON.stringify(counts, null, 2)}\n`);
    const files = Object.keys(counts).length;
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
    console.log(`Wrote ${BASELINE}: ${total} queries in ${files} files.`);
    return;
  }
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  const { over, under } = compare(counts, baseline);
  for (const { file, count, allowed } of under) {
    console.log(`${file}: ${count} left, baseline allows ${allowed}. Lower it in ${BASELINE}.`);
  }
  if (over.length === 0) {
    console.log("Integration tests: no new LIMIT 1 query without ORDER BY.");
    return;
  }
  for (const { file, count, allowed } of over) {
    console.error(`${file}: ${count} unordered LIMIT 1 queries, baseline allows ${allowed}.`);
  }
  console.error("A LIMIT 1 with no ORDER BY takes whichever row Postgres returns first,");
  console.error("and that changes between runs. Add an ORDER BY, or the SQL comment");
  console.error("`-- one row` when the WHERE clause can only match one row.");
  process.exitCode = 1;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  main();
}
