import type { HelpPictureName } from "./pictures/crops";

export interface HelpRun {
  text: string;
  style?: "bold" | "italic" | "code";
  /** A help page and section, or a full web address. */
  href?: string;
}

interface Placed {
  inNote?: true;
  inStep?: true;
}

export type HelpBlock =
  | (Placed & { type: "section"; id: string; text: string })
  | (Placed & { type: "subsection"; id: string; text: string })
  | (Placed & { type: "paragraph"; runs: HelpRun[] })
  | (Placed & { type: "item"; runs: HelpRun[]; number?: number; nested?: true })
  | (Placed & { type: "step"; runs: HelpRun[]; number: number })
  | (Placed & { type: "table"; head: HelpRun[][]; rows: HelpRun[][][] })
  | (Placed & { type: "pictures"; names: HelpPictureName[] });

export interface HelpPageContent {
  /** What the address names, as in `/help?page=shift-requests`. */
  slug: string;
  title: string;
  description: string;
  blocks: HelpBlock[];
}

export interface HelpGroup {
  title: string;
  /** What the group's pages cover for this person, in one line. */
  summary: string;
  picture?: HelpPictureName;
  pages: HelpPageContent[];
}

export function helpHref(page: string, section?: string): string {
  return `/help?page=${page}${section ? `#${section}` : ""}`;
}
