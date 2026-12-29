"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { FilterDivider, FilterField, FilterPanelShell } from "@/components/staff/FilterPanelShell";
import { CheckboxChoices } from "@/components/ui/checkbox-choices";
import { NumericBadge } from "@/components/ui/numeric-badge";
import { Pagination } from "@/components/ui/pagination";
import { SortIcon } from "@/components/ui/sort-icon";
import { SpanTabs } from "@/components/ui/span-tabs";
import { cn } from "@/lib/utils";
import { plural } from "./labels";
import { FindBox } from "./PortalFind";
import {
  filterRows,
  sortRows,
  type SortDirection,
  type SortValue,
  type TableFilter,
  type TableView,
} from "./table-rows";

const PAGE_SIZE = 50;

export interface TableColumn<T> {
  id: string;
  label: string;
  cell: (row: T) => ReactNode;
  /** What the column sorts by. Left out for a column that doesn't sort. */
  sortBy?: (row: T) => SortValue;
  /** The way a first click sorts it: dates and counts read best highest first. */
  startsDescending?: boolean;
  align?: "right";
  /** Dropped when the window is narrower than this. */
  from?: "sm" | "md" | "lg" | "xl";
}

const FROM: Record<NonNullable<TableColumn<unknown>["from"]>, string> = {
  sm: "max-sm:hidden",
  md: "max-md:hidden",
  lg: "max-lg:hidden",
  xl: "max-xl:hidden",
};

const cellClass = <T,>(column: TableColumn<T>) =>
  cn(
    "first:pl-4 last:pr-4 px-3",
    column.align === "right" && "text-right md:not-last:pr-8",
    column.from && FROM[column.from],
  );

/** A name with a quieter line under it, as most first columns read. */
export function CellText({ title, detail }: { title: ReactNode; detail?: ReactNode }) {
  return (
    <span className="block min-w-0 max-sm:[overflow-wrap:anywhere]">
      <span className="block sm:break-words font-medium text-[var(--dg-color-text-primary)]">
        {title}
      </span>
      {detail ? (
        <span className="block sm:break-words text-[13px] text-[var(--dg-color-text-muted)]">
          {detail}
        </span>
      ) : null}
    </span>
  );
}

/** Lets rows be picked for one action. One thing on several rows is picked once. */
export interface TableChoice<T> {
  chosen: ReadonlySet<string>;
  onChange: (chosen: Set<string>) => void;
  keyOf: (row: T) => string;
  /** Names a row to a screen reader. */
  label: (row: T) => string;
  can: (row: T) => boolean;
}

/** Rows and columns alone, for a short table inside a page. */
export function PlainTable<T>({
  label,
  columns,
  rows,
  rowKey,
  onOpen,
  sort,
  onSort,
  choice,
}: {
  label: string;
  columns: TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  /** Opens a row, or null for a row with nothing to open. */
  onOpen?: (row: T) => (() => void) | null;
  sort?: { id: string; direction: SortDirection };
  onSort?: (column: TableColumn<T>) => void;
  choice?: TableChoice<T>;
}) {
  const choosable = choice ? [...new Set(rows.filter(choice.can).map(choice.keyOf))] : [];
  const allChosen = choosable.length > 0 && choosable.every((key) => choice?.chosen.has(key));
  const choose = (keys: string[], on: boolean) => {
    const next = new Set(choice?.chosen);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    choice?.onChange(next);
  };
  const drawRow = (row: T) => {
    const open = onOpen?.(row) ?? null;
    return (
      <tr
        key={rowKey(row)}
        className={cn(
          "border-b border-[var(--dg-color-border-light)] last:border-0",
          open && "cursor-pointer hover:bg-[var(--dg-color-bg-secondary)]",
        )}
        onClick={
          open
            ? (event) => {
                // A button or link inside the row does its own job.
                if (!(event.target as HTMLElement).closest("button, a, label")) open();
              }
            : undefined
        }
      >
        {choice ? (
          <td className="w-11 pl-4">
            <label className="flex h-11 items-center">
              <input
                type="checkbox"
                className="dg-checkbox"
                aria-label={choice.label(row)}
                checked={choice.chosen.has(choice.keyOf(row))}
                disabled={!choice.can(row)}
                onChange={(event) => choose([choice.keyOf(row)], event.target.checked)}
              />
            </label>
          </td>
        ) : null}
        {columns.map((column, index) => (
          <td
            key={column.id}
            className={cn(
              cellClass(column),
              "dg-tabular-nums h-11 py-1.5 align-middle text-[var(--dg-color-text-secondary)]",
            )}
          >
            {index === 0 && open ? (
              <Button className="dg-table-row-link whitespace-normal!" onClick={open}>
                {column.cell(row)}
              </Button>
            ) : (
              column.cell(row)
            )}
          </td>
        ))}
      </tr>
    );
  };

  return (
    <div className="overflow-x-auto rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)]">
      <table aria-label={label} className="w-full border-collapse text-left text-[14px]">
        <thead>
          <tr className="border-b border-[var(--dg-color-border)]">
            {choice ? (
              <th scope="col" className="w-11 pl-4">
                <label className="flex h-9 items-center">
                  <input
                    type="checkbox"
                    className="dg-checkbox"
                    aria-label="Select all shown"
                    checked={allChosen}
                    disabled={choosable.length === 0}
                    onChange={(event) => choose(choosable, event.target.checked)}
                  />
                </label>
              </th>
            ) : null}
            {columns.map((column) => {
              const sorted = sort?.id === column.id;
              return (
                <th
                  key={column.id}
                  scope="col"
                  aria-sort={
                    sorted ? (sort.direction === "asc" ? "ascending" : "descending") : undefined
                  }
                  className={cn(
                    cellClass(column),
                    "h-9 text-[13px] font-medium whitespace-nowrap text-[var(--dg-color-text-muted)]",
                  )}
                >
                  {onSort && column.sortBy ? (
                    <Button
                      className="inline-flex cursor-pointer items-center gap-1.5 bg-transparent font-medium hover:text-[var(--dg-color-text-primary)]"
                      onClick={() => onSort(column)}
                    >
                      {column.label}
                      <SortIcon active={sorted} dir={sorted ? sort.direction : "asc"} />
                    </Button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>{rows.map(drawRow)}</tbody>
      </table>
    </div>
  );
}

export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading"
      className="rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] [&>*+*]:border-t [&>*+*]:border-[var(--dg-color-border-light)]"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex h-11 items-center gap-6 px-4">
          <div className="dg-skeleton h-3.5 w-1/4" />
          <div className="dg-skeleton h-3.5 w-1/6" />
          <div className="dg-skeleton h-3.5 w-1/5 max-md:hidden" />
        </div>
      ))}
    </div>
  );
}

/** A full list: its views, search and filters in one row, then the table and its pages. */
export function PortalTable<T, V extends string = string>({
  label,
  one,
  many,
  columns,
  rows,
  rowKey,
  onOpen,
  loading = false,
  searching = false,
  startSort,
  views,
  view,
  onView,
  searchLabel,
  searchOf,
  term: controlledTerm,
  onTerm,
  filters = [],
  only,
  around = (table) => table,
  countOf,
  choice,
  empty,
}: {
  label: string;
  one: string;
  many?: string;
  columns: TableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  onOpen?: (row: T) => (() => void) | null;
  loading?: boolean;
  /** A search is still running, so an empty list isn't an answer yet. */
  searching?: boolean;
  startSort?: { id: string; direction: SortDirection };
  views?: TableView<T, V>[];
  view?: V;
  onView?: (view: V) => void;
  searchLabel?: string;
  searchOf?: (row: T) => readonly (string | null | undefined)[];
  /** The search, when the page needs what is typed for a search of its own. */
  term?: string;
  onTerm?: (term: string) => void;
  filters?: TableFilter<T>[];
  /** The part of the rows shown, named by its key, when a page shows one part at a time. */
  only?: { key: string; match: (row: T) => boolean };
  /** Draws around the table, given every row its view, search and filters let through. */
  around?: (table: ReactNode, found: readonly T[]) => ReactNode;
  /** What a row counts as, when one thing can stand on several rows. */
  countOf?: (row: T) => string;
  choice?: TableChoice<T>;
  empty: string;
}) {
  const [ownTerm, setOwnTerm] = useState("");
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);
  const [filtering, setFiltering] = useState(false);
  const [sort, setSort] = useState(startSort);
  const [page, setPage] = useState(1);
  const [part, setPart] = useState(only?.key);
  if (part !== only?.key) {
    setPart(only?.key);
    setPage(1);
  }
  const term = controlledTerm ?? ownTerm;

  // A filter with one possible answer can't narrow anything.
  const useful = filters.filter((filter) => filter.options.length > 1);
  const found = filterRows(rows, { term, searchOf, filters: useful, chosen });
  const matching = only ? found.filter(only.match) : found;
  const current = views?.find((item) => item.value === view) ?? views?.[0];
  const inView = current?.match ? matching.filter(current.match) : matching;
  const sortColumn = columns.find((column) => column.id === sort?.id);
  const ordered =
    sort && sortColumn?.sortBy ? sortRows(inView, sortColumn.sortBy, sort.direction) : inView;
  const pages = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  const shownPage = Math.min(page, pages);
  const from = (shownPage - 1) * PAGE_SIZE;
  const countRows = (list: readonly T[]) =>
    countOf ? new Set(list.map(countOf)).size : list.length;
  const total = plural(countRows(ordered), one, many);
  const shown = ordered.slice(from, from + PAGE_SIZE);
  const ticked = useful.reduce((sum, { id }) => sum + (chosen[id]?.length ?? 0), 0);
  const narrowed = ticked > 0 || term.trim() !== "";

  function handleSort(column: TableColumn<T>) {
    const first: SortDirection = column.startsDescending ? "desc" : "asc";
    setSort((now) =>
      now?.id === column.id
        ? { id: column.id, direction: now.direction === "asc" ? "desc" : "asc" }
        : { id: column.id, direction: first },
    );
    setPage(1);
  }

  return around(
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {views && views.length > 1 && current ? (
          <div className="max-w-full overflow-x-auto">
            <SpanTabs<V>
              aria-label={`${label} shown`}
              items={views.map((item) => {
                const count = countRows(item.match ? matching.filter(item.match) : matching);
                return {
                  value: item.value,
                  label: item.label,
                  count: loading ? undefined : count,
                  countLabel: String(count),
                  countMax: 9999,
                };
              })}
              value={current.value}
              onChange={(next) => {
                setPage(1);
                onView?.(next);
              }}
            />
          </div>
        ) : null}
        <div className="flex min-w-[220px] flex-1 items-center justify-end gap-2">
          {searchLabel ? (
            <div className="w-full max-w-[320px] max-md:max-w-none">
              <FindBox
                value={term}
                onChange={(next) => {
                  setPage(1);
                  (onTerm ?? setOwnTerm)(next);
                }}
                label={searchLabel}
              />
            </div>
          ) : null}
          {useful.length > 0 ? (
            <Button
              ref={setFilterAnchor}
              className="dg-btn dg-btn-secondary shrink-0"
              aria-expanded={filtering}
              onClick={() => setFiltering((open) => !open)}
            >
              Filter
              {ticked > 0 ? (
                <NumericBadge count={ticked} tone="label" className="dg-btn-count" />
              ) : null}
            </Button>
          ) : null}
        </div>
      </div>
      {useful.length > 0 ? (
        <FilterPanelShell
          open={filtering}
          onClose={() => setFiltering(false)}
          anchorRef={filterAnchor}
          hasActiveFilters={ticked > 0}
          onClearAll={() => setChosen({})}
        >
          {useful.map((filter, index) => {
            const value = chosen[filter.id] ?? [];
            const set = (next: string[]) => {
              setPage(1);
              setChosen((now) => ({ ...now, [filter.id]: next }));
            };
            return (
              <div key={filter.id}>
                {index > 0 ? <FilterDivider /> : null}
                <FilterField
                  label={filter.label}
                  onClear={value.length > 0 ? () => set([]) : undefined}
                >
                  <CheckboxChoices
                    aria-label={filter.label}
                    items={filter.options}
                    value={value}
                    onChange={set}
                  />
                </FilterField>
              </div>
            );
          })}
        </FilterPanelShell>
      ) : null}
      {loading || (searching && shown.length === 0) ? (
        <TableSkeleton />
      ) : shown.length === 0 ? (
        <EmptyState
          size="compact"
          title={narrowed ? "No matches" : empty}
          description={narrowed ? "Change the search or the filters." : undefined}
        />
      ) : (
        <>
          <PlainTable
            label={label}
            columns={columns}
            rows={shown}
            rowKey={rowKey}
            onOpen={onOpen}
            sort={sort}
            onSort={handleSort}
            choice={choice}
          />
          {pages > 1 ? (
            <Pagination
              page={shownPage}
              totalPages={pages}
              onPageChange={setPage}
              summary={`Showing ${from + 1}-${from + shown.length} of ${total}`}
            />
          ) : (
            <p className="dg-tabular-nums m-0 text-[13px] text-[var(--dg-color-text-muted)]">
              {total}
            </p>
          )}
        </>
      )}
    </div>,
    current?.match ? found.filter(current.match) : found,
  );
}
