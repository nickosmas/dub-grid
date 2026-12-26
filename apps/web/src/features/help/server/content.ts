import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PermissionContext } from "@dubgrid/authz";
import { helpHref, type HelpBlock, type HelpGroup, type HelpRun } from "../types";
import { HELP_GROUPS, type HelpPageRule } from "./access";
import { parseHelpMarkdown } from "./markdown";
import { groupCard, withPictures } from "./pictures";

interface HelpSource {
  title: string;
  description: string;
  blocks: HelpBlock[];
}

/**
 * `next.config.ts` ships this folder with the route that reads it. A server
 * runs from `apps/web`, or from the root the files were copied under.
 */
const DOCS_DIR = ["../../docs", "docs"]
  .map((folder) => path.join(/* turbopackIgnore: true */ process.cwd(), folder))
  .find((folder) => existsSync(path.join(folder, "introduction.mdx")));

export const slugOf = (file: string) => file.slice(file.lastIndexOf("/") + 1);

const RULES = HELP_GROUPS.flatMap((group) => group.pages);

function readField(frontmatter: string, name: string): string {
  const value = new RegExp(`^${name}: (".*")$`, "m").exec(frontmatter)?.[1];
  if (!value) throw new Error(`Help page has no ${name}`);
  return JSON.parse(value) as string;
}

export async function readHelpSource(file: string): Promise<HelpSource> {
  if (!DOCS_DIR) throw new Error("The docs folder is missing");
  const source = await readFile(path.join(DOCS_DIR, `${file}.mdx`), "utf8");
  const [, frontmatter, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source) ?? [];
  if (!frontmatter) throw new Error(`Help page ${file} has no frontmatter`);
  return {
    title: readField(frontmatter, "title"),
    description: readField(frontmatter, "description"),
    blocks: parseHelpMarkdown(body),
  };
}

let sources: Promise<Map<string, HelpSource>> | null = null;

function readAllSources(): Promise<Map<string, HelpSource>> {
  sources ??= Promise.all(
    RULES.map(async ({ file }) => [file, await readHelpSource(file)] as const),
  ).then((entries) => new Map(entries));
  sources.catch(() => {
    sources = null;
  });
  return sources;
}

/** A page's blocks without the sections this person may not read. */
function allowedBlocks(rule: HelpPageRule, blocks: HelpBlock[], person: PermissionContext) {
  let isAllowed = true;
  return blocks.filter((block) => {
    if (block.type === "section") isAllowed = rule.sections?.[block.id]?.(person) ?? true;
    return isAllowed;
  });
}

/** Resolves a link inside `docs/`; null when this person can't open where it goes. */
type ResolveLink = (href: string) => string | null;

/** Takes out links that lead nowhere, with the "See ..." that introduced them. */
function resolveRuns(runs: HelpRun[], resolve: ResolveLink): HelpRun[] {
  const result: HelpRun[] = [];
  let rest = runs;
  while (rest.length > 0) {
    const [run, ...after] = rest;
    rest = after;
    if (!run.href) {
      result.push(run);
      continue;
    }
    const href = resolve(run.href);
    if (href) {
      result.push({ ...run, href });
      continue;
    }
    const before = result.at(-1);
    const next = after[0];
    const isSentence = before && /(^|[.:] )See (the )?$/.test(before.text);
    const isAside = before && / \(see (the )?$/.test(before.text);
    const closing = next && !next.href ? /^\)/.exec(next.text) : null;
    const sentenceEnd = next && !next.href ? /^[^.]*\.( |$)/.exec(next.text) : null;
    const isClause = before && /; see (the )?$/.test(before.text);
    if (before && isClause && next?.text.startsWith(".")) {
      result[result.length - 1] = { ...before, text: before.text.replace(/; see (the )?$/, "") };
    } else if (before && isAside && closing) {
      result[result.length - 1] = { ...before, text: before.text.replace(/ \(see (the )?$/, "") };
      rest = [{ ...next, text: next.text.slice(1) }, ...after.slice(1)];
    } else if (before && isSentence && sentenceEnd) {
      result[result.length - 1] = { ...before, text: before.text.replace(/See (the )?$/, "") };
      rest = [{ ...next, text: next.text.slice(sentenceEnd[0].length) }, ...after.slice(1)];
    } else {
      result.push({ text: run.text });
    }
  }
  return result.filter((run) => run.text !== "");
}

function resolveBlocks(blocks: HelpBlock[], resolve: ResolveLink): HelpBlock[] {
  return blocks.flatMap((block): HelpBlock[] => {
    if (block.type === "section" || block.type === "subsection") return [block];
    if (block.type === "pictures") return [block];
    if (block.type === "table") {
      const cells = (row: HelpRun[][]) => row.map((cell) => resolveRuns(cell, resolve));
      return [{ ...block, head: cells(block.head), rows: block.rows.map(cells) }];
    }
    // A list item that opens with a link is only there to point at that page.
    const [first] = block.runs;
    if (block.type === "item" && first?.href && !resolve(first.href)) return [];
    const runs = resolveRuns(block.runs, resolve);
    return runs.some((run) => run.text.trim()) ? [{ ...block, runs }] : [];
  });
}

const anchorsOf = (blocks: HelpBlock[]) =>
  new Set(
    blocks.flatMap((block) =>
      block.type === "section" || block.type === "subsection" ? [block.id] : [],
    ),
  );

/** The help this person may read. Nothing else about the other pages is included. */
export async function helpFor(person: PermissionContext): Promise<HelpGroup[]> {
  const all = await readAllSources();
  const readable = new Map<string, HelpBlock[]>();
  for (const rule of RULES) {
    if (!rule.allows(person)) continue;
    const blocks = allowedBlocks(rule, all.get(rule.file)!.blocks, person);
    readable.set(rule.file, withPictures(rule.file, blocks, person));
  }
  const anchors = new Map([...readable].map(([file, blocks]) => [file, anchorsOf(blocks)]));

  const resolveFrom =
    (from: string): ResolveLink =>
    (href) => {
      if (/^https?:/.test(href)) return href;
      const [target, anchor] = href.split("#");
      const file = target.replace(/^\//, "") || from;
      const open = anchors.get(file);
      if (!open || (anchor && !open.has(anchor))) return null;
      return helpHref(slugOf(file), anchor);
    };

  return HELP_GROUPS.map(({ title, pages }) => ({
    title,
    ...groupCard(title, person),
    pages: pages.flatMap(({ file }) => {
      const blocks = readable.get(file);
      if (!blocks) return [];
      const source = all.get(file)!;
      return [
        {
          slug: slugOf(file),
          title: source.title,
          description: source.description,
          blocks: resolveBlocks(blocks, resolveFrom(file)),
        },
      ];
    }),
  })).filter((group) => group.pages.length > 0);
}
