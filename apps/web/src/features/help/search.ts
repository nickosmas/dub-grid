import type { HelpBlock, HelpGroup, HelpRun } from "./types";

export interface HelpMatch {
  slug: string;
  section?: string;
  /** The page a section is on, or the group a page is in. */
  context: string;
  title: string;
  excerpt: { text: string; isMatch: boolean }[];
}

interface Entry {
  slug: string;
  section?: string;
  context: string;
  pageTitle: string;
  title: string;
  text: string;
}

const EXCERPT_LENGTH = 170;
const LEAD_IN = 60;
/** Words nearly every page has, which would drown out the ones that matter. */
const COMMON_WORDS = new Set(
  "a an and are can do does for how i in is it my of on or the to what when where with".split(" "),
);

const textOf = (runs: HelpRun[]) => runs.map((run) => run.text).join("");

function blockText(block: HelpBlock): string {
  if (block.type === "section" || block.type === "subsection") return block.text;
  if (block.type === "pictures") return "";
  if (block.type !== "table") return textOf(block.runs);
  return block.rows.map((row) => `${row.map(textOf).join(": ")}.`).join(" ");
}

/** One entry a page and one a heading, each with the text under it. */
export function indexHelp(groups: HelpGroup[]): Entry[] {
  return groups.flatMap((group) =>
    group.pages.flatMap(({ slug, title, description, blocks }) => {
      const page = { slug, pageTitle: title };
      const entries: Entry[] = [{ ...page, context: group.title, title, text: description }];
      for (const block of blocks) {
        if (block.type === "section" || block.type === "subsection") {
          entries.push({ ...page, section: block.id, context: title, title: block.text, text: "" });
        } else {
          entries[entries.length - 1].text += ` ${blockText(block)}`;
        }
      }
      return entries;
    }),
  );
}

function countOf(text: string, word: string): number {
  return text.split(word).length - 1;
}

function scoreOf(entry: Entry, words: string[], phrase: string): number {
  const title = entry.title.toLowerCase();
  const pageTitle = entry.pageTitle.toLowerCase();
  const text = entry.text.toLowerCase();
  let score = text.includes(phrase) ? 6 : 0;
  for (const word of words) {
    const count = countOf(text, word);
    if (!count && !title.includes(word) && !pageTitle.includes(word)) return 0;
    score += (title.includes(word) ? 8 : 0) + (pageTitle.includes(word) ? 4 : 0);
    score += 3 * Math.min(5, count);
  }
  return score;
}

function excerptOf(source: string, words: string[], phrase: string): HelpMatch["excerpt"] {
  const text = source.trim();
  const lower = text.toLowerCase();
  const phraseAt = lower.indexOf(phrase);
  const found = phraseAt >= 0 ? phraseAt : Math.max(0, lower.indexOf(words[0]));
  const from = found > LEAD_IN ? text.indexOf(" ", found - LEAD_IN) + 1 : 0;
  let cut = text.slice(from, from + EXCERPT_LENGTH);
  if (from + EXCERPT_LENGTH < text.length) cut = `${cut.slice(0, cut.lastIndexOf(" "))}...`;
  if (from > 0) cut = `...${cut}`;
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return cut
    .split(new RegExp(`(${pattern})`, "i"))
    .filter(Boolean)
    .map((part) => ({ text: part, isMatch: words.includes(part.toLowerCase()) }));
}

/** Where every word typed is found, the closest first. */
export function searchHelp(index: Entry[], typed: string): HelpMatch[] {
  const phrase = typed.trim().toLowerCase();
  const all = phrase.split(/[\s?.,!]+/).filter(Boolean);
  const telling = all.filter((word) => !COMMON_WORDS.has(word));
  const words = telling.length > 0 ? telling : all;
  if (words.length === 0) return [];
  return index
    .map((entry) => ({ entry, score: scoreOf(entry, words, phrase) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ entry }) => ({
      slug: entry.slug,
      section: entry.section,
      context: entry.context,
      title: entry.title,
      excerpt: excerptOf(entry.text, words, phrase),
    }));
}
