import { Fragment, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { HelpPictures } from "./pictures/HelpPictures";
import type { HelpBlock, HelpRun } from "./types";

type OpenHelp = (event: MouseEvent<HTMLAnchorElement>) => void;

const CARD = "rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)]";
const RUN_CLASSES: Record<NonNullable<HelpRun["style"]>, string> = {
  bold: "font-semibold text-[var(--dg-color-text-primary)]",
  italic: "italic",
  code: "rounded-[var(--dg-radius-xs)] bg-[var(--dg-color-bg-secondary)] px-1.5 py-0.5 font-mono text-[0.9em] text-[var(--dg-color-text-primary)]",
};

function Runs({ runs, onOpen }: { runs: HelpRun[]; onOpen: OpenHelp }) {
  return runs.map((run, index) => {
    if (run.href) {
      const isOutside = !run.href.startsWith("/");
      return (
        <a
          key={index}
          href={run.href}
          {...(isOutside ? { target: "_blank", rel: "noopener noreferrer" } : { onClick: onOpen })}
          className="text-[var(--dg-color-link)] underline decoration-[var(--dg-color-brand-border)] underline-offset-[3px] hover:decoration-current"
        >
          {run.text}
        </a>
      );
    }
    if (!run.style) return <Fragment key={index}>{run.text}</Fragment>;
    const Tag = run.style === "code" ? "code" : run.style === "italic" ? "em" : "strong";
    return (
      <Tag key={index} className={RUN_CLASSES[run.style]}>
        {run.text}
      </Tag>
    );
  });
}

type ItemBlock = Extract<HelpBlock, { type: "item" }>;
type TableBlock = Extract<HelpBlock, { type: "table" }>;

/** Items in a row, with the nested ones inside the item they belong to. */
function List({ items, onOpen }: { items: ItemBlock[]; onOpen: OpenHelp }) {
  const tops: { item: ItemBlock; children: ItemBlock[] }[] = [];
  for (const item of items) {
    const parent = tops.at(-1);
    if (item.nested && parent) parent.children.push({ ...item, nested: undefined });
    else tops.push({ item, children: [] });
  }
  const isNumbered = items[0].number !== undefined;
  const Tag = isNumbered ? "ol" : "ul";
  return (
    <Tag
      start={isNumbered ? items[0].number : undefined}
      className={`m-0 flex flex-col gap-2 pl-6 marker:text-[var(--dg-color-text-subtle)] ${isNumbered ? "list-decimal" : "list-disc"}`}
    >
      {tops.map(({ item, children }, index) => (
        <li key={index} className="pl-1">
          <Runs runs={item.runs} onOpen={onOpen} />
          {children.length > 0 && (
            <div className="mt-2">
              <List items={children} onOpen={onOpen} />
            </div>
          )}
        </li>
      ))}
    </Tag>
  );
}

const lengthOf = (cell: HelpRun[] = []) => cell.reduce((total, run) => total + run.text.length, 0);

function HelpTable({ head, rows, onOpen }: Omit<TableBlock, "type"> & { onOpen: OpenHelp }) {
  // Wide enough for the longest cell, with none squeezed to a word a line. A
  // phone sizes the columns itself, so no word is ever split.
  const lengths = head.map((_, column) =>
    Math.min(120, Math.max(...rows.map((row) => lengthOf(row[column])))),
  );
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  const cell = "px-4 py-2.5 text-left align-top";
  return (
    <div
      className={`${CARD} overflow-x-auto bg-[var(--dg-color-surface)]`}
      tabIndex={0}
      role="group"
    >
      <table
        className={`w-full border-collapse sm:table-fixed text-[length:var(--dg-fs-body-sm)] leading-normal ${head.length > 2 ? "min-w-[540px]" : ""}`}
      >
        <colgroup>
          {lengths.map((length, index) => (
            <col
              key={index}
              style={
                {
                  width: `${Math.max(head.length > 2 ? 0.24 : 0.3, length / total) * 100}%`,
                } as CSSProperties
              }
            />
          ))}
        </colgroup>
        <thead className="bg-[var(--dg-color-surface-footer)] text-[length:var(--dg-fs-label)] text-[var(--dg-color-text-primary)]">
          <tr>
            {head.map((title, index) => (
              <th key={index} scope="col" className={`${cell} font-semibold`}>
                <Runs runs={title} onOpen={onOpen} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="border-t border-[var(--dg-color-border)]">
              {row.map((runs, index) => (
                <td key={index} className={`${cell} break-words`}>
                  <Runs runs={runs} onOpen={onOpen} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block, onOpen }: { block: HelpBlock; onOpen: OpenHelp }) {
  switch (block.type) {
    case "section":
      return (
        <h2
          id={block.id}
          className="m-0 mt-5 scroll-mt-6 text-[20px] leading-[1.3] font-semibold text-[var(--dg-color-text-primary)]"
        >
          {block.text}
        </h2>
      );
    case "subsection":
      return (
        <h3
          id={block.id}
          className="m-0 mt-2 scroll-mt-6 text-[length:var(--dg-fs-title)] leading-[1.4] font-semibold text-[var(--dg-color-text-primary)]"
        >
          {block.text}
        </h3>
      );
    case "step":
      return (
        <h3 className="m-0 mt-3 flex items-center gap-3 text-[length:var(--dg-fs-title)] leading-[1.4] font-semibold text-[var(--dg-color-text-primary)]">
          <span className="flex size-[26px] flex-none items-center justify-center rounded-full bg-[var(--dg-color-nav-active-bg)] text-[length:var(--dg-fs-label)] tabular-nums">
            {block.number}
          </span>
          <span>
            <Runs runs={block.runs} onOpen={onOpen} />
          </span>
        </h3>
      );
    case "table":
      return <HelpTable head={block.head} rows={block.rows} onOpen={onOpen} />;
    case "pictures":
      return <HelpPictures names={block.names} />;
    case "item":
      return <List items={[block]} onOpen={onOpen} />;
    case "paragraph":
      return (
        <p className="m-0">
          <Runs runs={block.runs} onOpen={onOpen} />
        </p>
      );
  }
}

/** Runs of blocks that share a wrapper: a list, a note, or a step's text. */
function groupBy(blocks: HelpBlock[], keyOf: (block: HelpBlock) => string): HelpBlock[][] {
  const groups: HelpBlock[][] = [];
  let last = "";
  for (const block of blocks) {
    const key = keyOf(block);
    if (key && key === last) groups[groups.length - 1].push(block);
    else groups.push([block]);
    last = key;
  }
  return groups;
}

function renderLists(blocks: HelpBlock[], onOpen: OpenHelp): ReactNode {
  return groupBy(blocks, (block) => (block.type === "item" ? "list" : "")).map((group, index) =>
    group[0].type === "item" ? (
      <List key={index} items={group as ItemBlock[]} onOpen={onOpen} />
    ) : (
      <BlockView key={index} block={group[0]} onOpen={onOpen} />
    ),
  );
}

export function HelpArticle({ blocks, onOpen }: { blocks: HelpBlock[]; onOpen: OpenHelp }) {
  const wrapperOf = (block: HelpBlock) => (block.inNote ? "note" : block.inStep ? "step" : "text");
  return (
    <div className="flex flex-col gap-4 text-[length:var(--dg-fs-body)] leading-[1.65] text-[var(--dg-color-text-muted)]">
      {groupBy(blocks, wrapperOf).map((group, index) => {
        const wrapper = wrapperOf(group[0]);
        const content = renderLists(group, onOpen);
        if (wrapper === "text") return <Fragment key={index}>{content}</Fragment>;
        const className =
          wrapper === "note"
            ? `${CARD} bg-[var(--dg-color-surface-footer)] px-4 py-3.5`
            : "pl-[38px]";
        return (
          <div
            key={index}
            role={wrapper === "note" ? "note" : undefined}
            className={`flex flex-col gap-4 ${className}`}
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}
