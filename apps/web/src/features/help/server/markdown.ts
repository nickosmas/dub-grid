import type { HelpBlock, HelpRun } from "../types";

/** The anchor a heading gets, the same one links in `docs/` point at. */
export function anchorOf(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[*`'’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const RUN =
  /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|`([^`]+)`|<kbd>(.+?)<\/kbd>|(?<!\w)[*_]([^*_\s][^*_]*)[*_](?!\w)|<(https?:\/\/[^>]+)>/g;

function plain(text: string): string {
  return text
    .replace(/\\([|*_<>[\]])/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function parseRuns(source: string): HelpRun[] {
  const text = source.trim().replace(/\s+/g, " ");
  const runs: HelpRun[] = [];
  let end = 0;
  for (const match of text.matchAll(RUN)) {
    if (match.index > end) runs.push({ text: plain(text.slice(end, match.index)) });
    end = match.index + match[0].length;
    const [, label, href, bold, code, key, italic, address] = match;
    if (label && href) runs.push({ text: plain(label.replace(/\*\*|`/g, "")), href });
    else if (bold) {
      for (const run of parseRuns(bold)) runs.push(run.href ? run : { ...run, style: "bold" });
    } else if (code || key) runs.push({ text: code ?? key, style: "code" });
    else if (italic) runs.push({ text: plain(italic), style: "italic" });
    else if (address) runs.push({ text: address, href: address });
  }
  if (end < text.length) runs.push({ text: plain(text.slice(end)) });
  return runs;
}

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map(parseRuns);

const ITEM = /^(\s*)(?:-|(\d+)\.)\s+(.*)$/;
const startsBlock = (line: string) => ITEM.test(line) || /^\s*[|#<]/.test(line);

/**
 * Reads the part of MDX the help pages use: headings, paragraphs, lists,
 * tables, notes, steps and cards. `content.test.ts` fails on a page that uses
 * anything else, so a new construct is never shown as raw text.
 */
export function parseHelpMarkdown(source: string): HelpBlock[] {
  const lines = source.split("\n");
  const blocks: HelpBlock[] = [];
  let at = 0;
  let stepNumber = 0;
  let inStep = false;
  let inNote = false;

  const add = (block: HelpBlock) =>
    blocks.push({ ...block, ...(inStep && { inStep }), ...(inNote && { inNote }) } as HelpBlock);
  /** The rest of a paragraph or list item that wraps onto the next lines. */
  const readWrapped = (first: string) => {
    let text = first;
    while (at < lines.length && lines[at].trim() && !startsBlock(lines[at])) {
      text += ` ${lines[at].trim()}`;
      at += 1;
    }
    return parseRuns(text);
  };

  while (at < lines.length) {
    const line = lines[at];
    const text = line.trim();
    at += 1;
    if (!text) continue;

    if (/^<\/?(Steps|CardGroup)\b/.test(text)) {
      stepNumber = 0;
      continue;
    }
    const step = /^<Step title="(.+?)">$/.exec(text);
    if (step) {
      stepNumber += 1;
      inStep = false;
      add({ type: "step", number: stepNumber, runs: parseRuns(step[1]) });
      inStep = true;
      continue;
    }
    if (text === "</Step>") {
      inStep = false;
      continue;
    }
    if (text === "<Note>" || text === "</Note>") {
      inNote = text === "<Note>";
      continue;
    }

    const heading = /^(#{2,4})\s+(.*)$/.exec(text);
    if (heading) {
      const title = plain(heading[2].replace(/[*`]/g, ""));
      const type = heading[1].length === 2 ? "section" : "subsection";
      add({ type, id: anchorOf(title), text: title });
      continue;
    }

    if (text.startsWith("|")) {
      const rows = [splitRow(text)];
      while (at < lines.length && lines[at].trim().startsWith("|")) {
        rows.push(splitRow(lines[at]));
        at += 1;
      }
      add({ type: "table", head: rows[0], rows: rows.slice(2) });
      continue;
    }

    const item = ITEM.exec(line);
    if (item) {
      const [, indent, number, rest] = item;
      add({
        type: "item",
        runs: readWrapped(rest),
        ...(number && { number: Number(number) }),
        ...(!inStep && indent.length >= 2 && { nested: true }),
      });
      continue;
    }

    add({ type: "paragraph", runs: readWrapped(text) });
  }
  return blocks;
}
