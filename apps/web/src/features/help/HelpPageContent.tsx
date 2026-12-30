"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import ProgressBar from "@/components/ProgressBar";
import { ProtectedRoute } from "@/components/RouteGuards";
import { SearchClearButton, clearSearchOnEscape } from "@/components/ui/search-clear";
import { openGuideList } from "@/features/guides/guide-store";
import { MOBILE, useMediaQuery, usePermissions } from "@/hooks";
import { helpQueryOptions } from "./client";
import { COMMON_QUESTIONS } from "./common-questions";
import { HelpArticle } from "./HelpArticle";
import { HelpPeek } from "./pictures/HelpPictures";
import { indexHelp, searchHelp, type HelpMatch } from "./search";
import { helpHref, type HelpGroup, type HelpPageContent as HelpPage } from "./types";
import { useCurrentSection } from "./useCurrentSection";

type OpenHelp = (event: MouseEvent<HTMLAnchorElement>) => void;

const MAX_RESULTS = 12;
/** Kept clear above and below the marked section when the list itself scrolls. */
const ROOM_IN_LIST = 40;
const LIST_CARD =
  "overflow-hidden rounded-[var(--dg-radius-lg)] border border-[var(--dg-color-border)] bg-[var(--dg-color-surface)]";
const LINK_ROW =
  "text-[var(--dg-color-text-primary)] no-underline transition-colors hover:bg-[var(--dg-color-surface-hover)]";
const HEADING =
  "m-0 mb-3 text-[length:var(--dg-fs-heading)] leading-[1.3] font-semibold text-[var(--dg-color-text-primary)]";
const TITLE =
  "m-0 text-[length:var(--dg-type-page-title-size)] leading-[1.2] font-bold text-[var(--dg-color-text-primary)]";

function HelpSearch({
  value,
  onChange,
  isLarge = false,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  isLarge?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className="dg-activity-search" role="search">
      <span className="dg-activity-search-icon">
        <Search size={isLarge ? 16 : 14} />
      </span>
      <input
        type="text"
        className="dg-input"
        style={isLarge ? { height: 48, paddingLeft: 36, fontSize: "var(--dg-fs-body)" } : undefined}
        placeholder={isLarge ? "Search, such as swap a shift" : "Search help"}
        aria-label="Search help"
        maxLength={100}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={clearSearchOnEscape(() => onChange(""))}
      />
      {value && <SearchClearButton onClear={() => onChange("")} />}
    </div>
  );
}

function LinkRows({
  links,
  className,
  onOpen,
}: {
  links: { href: string; label: string }[];
  className: string;
  onOpen: OpenHelp;
}) {
  return (
    <ul className={`${className} m-0 list-none divide-y divide-[var(--dg-color-border)] p-0`}>
      {links.map(({ href, label }) => (
        <li key={href}>
          <a
            href={href}
            onClick={onOpen}
            className={`flex min-h-[52px] items-center justify-between gap-4 px-4 py-2.5 text-[length:var(--dg-fs-body)] leading-[1.4] ${LINK_ROW}`}
          >
            {label}
            <ChevronRight
              size={16}
              aria-hidden
              className="flex-none text-[var(--dg-color-text-subtle)]"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}

function PageList({
  groups,
  current,
  onOpen,
}: {
  groups: HelpGroup[];
  current: string | null;
  onOpen: OpenHelp;
}) {
  const currentRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const link = (href: string, label: string, isCurrent: boolean) => (
    <a
      key={href}
      href={href}
      onClick={onOpen}
      ref={isCurrent ? currentRef : undefined}
      aria-current={isCurrent ? "page" : undefined}
      className={`block rounded-[var(--dg-radius-sm)] px-3 py-2 text-[length:var(--dg-type-navigation-size)] leading-[18px] font-medium no-underline transition-colors ${
        isCurrent
          ? "bg-[var(--dg-color-nav-active-bg)] text-[var(--dg-color-text-primary)]"
          : "text-[var(--dg-type-navigation-color)] hover:bg-[var(--dg-color-bg-secondary)] hover:text-[var(--dg-color-text-primary)]"
      }`}
    >
      {label}
    </a>
  );
  return (
    <nav aria-label="Help pages" className="min-h-0 flex-1 overflow-y-auto px-2 pt-3 pb-4">
      {link("/help", "Help home", current === null)}
      {groups.map((group) => (
        <div key={group.title}>
          <div className="px-3 pt-4 pb-1.5 text-[length:var(--dg-type-navigation-section-size)] font-semibold text-[var(--dg-type-navigation-section-color)]">
            {group.title}
          </div>
          {group.pages.map(({ slug, title }) => link(helpHref(slug), title, slug === current))}
        </div>
      ))}
    </nav>
  );
}

/** A group's card: its picture, what it covers, and on a phone every page in it. */
function TopicCard({
  group,
  isWide,
  isMobile,
  onOpen,
}: {
  group: HelpGroup;
  /** Alone on the last row, it takes the row with its picture at the left. */
  isWide: boolean;
  isMobile: boolean;
  onOpen: OpenHelp;
}) {
  const picture = group.picture && (
    <div className={isWide ? "lg:w-1/3 lg:flex-none" : undefined}>
      <HelpPeek name={group.picture} />
    </div>
  );
  const words = (
    <div className="p-4">
      <h3 className="m-0 text-[length:var(--dg-fs-title)] leading-[1.4] font-semibold text-[var(--dg-color-text-primary)]">
        {group.title}
      </h3>
      <p className="m-0 mt-1 text-[length:var(--dg-fs-body-sm)] leading-normal text-[var(--dg-color-text-muted)]">
        {group.summary}
      </p>
    </div>
  );
  if (isMobile) {
    return (
      <section className={LIST_CARD}>
        {picture}
        {words}
        <LinkRows
          onOpen={onOpen}
          links={group.pages.map(({ slug, title }) => ({ href: helpHref(slug), label: title }))}
          className="border-t border-[var(--dg-color-border)]"
        />
      </section>
    );
  }
  return (
    <a
      href={helpHref(group.pages[0].slug)}
      onClick={onOpen}
      className={`${LIST_CARD} ${LINK_ROW} block ${isWide ? "lg:col-span-3 lg:flex lg:items-center" : ""}`}
    >
      {picture}
      {words}
    </a>
  );
}

function HelpHome({
  groups,
  isMobile,
  onOpen,
}: {
  groups: HelpGroup[];
  isMobile: boolean;
  onOpen: OpenHelp;
}) {
  const { isImpersonating } = usePermissions();
  const pages = groups.flatMap((group) => group.pages);
  const questions = COMMON_QUESTIONS.filter(({ page, section }) =>
    pages
      .find(({ slug }) => slug === page)
      ?.blocks.some((block) => "id" in block && block.id === section),
  );
  return (
    <>
      <section className="mt-8">
        <h2 className={HEADING}>Browse by topic</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {groups.map((group, index) => (
            <TopicCard
              key={group.title}
              group={group}
              isWide={index === groups.length - 1 && groups.length % 3 === 1}
              isMobile={isMobile}
              onOpen={onOpen}
            />
          ))}
        </div>
      </section>
      <section className="mt-8">
        <h2 className={HEADING}>Common questions</h2>
        <LinkRows
          className={LIST_CARD}
          onOpen={onOpen}
          links={questions.map(({ question, page, section }) => ({
            href: helpHref(page, section),
            label: question,
          }))}
        />
      </section>
      {!isMobile && !isImpersonating && (
        <section className={`${LIST_CARD} mt-8 flex items-center justify-between gap-6 p-5`}>
          <div>
            <h2 className="m-0 text-[length:var(--dg-fs-title)] font-semibold text-[var(--dg-color-text-primary)]">
              Learn DubGrid
            </h2>
            <p className="m-0 mt-1 text-[length:var(--dg-fs-body-sm)] leading-normal text-[var(--dg-color-text-muted)]">
              Take a tour of a page, or practice where nothing you do affects your real schedule.
            </p>
          </div>
          <Button
            type="button"
            className="dg-btn dg-btn-secondary flex-none"
            onClick={openGuideList}
          >
            See tours and lessons
          </Button>
        </section>
      )}
    </>
  );
}

function SearchResults({
  typed,
  matches,
  onOpen,
}: {
  typed: string;
  matches: HelpMatch[];
  onOpen: OpenHelp;
}) {
  if (matches.length === 0) {
    return (
      <div className="mt-6">
        <EmptyState
          size="compact"
          title={`Nothing found for "${typed}"`}
          description="Try one word, such as swap, absence or password."
        />
      </div>
    );
  }
  const count =
    matches.length > MAX_RESULTS
      ? `The ${MAX_RESULTS} closest matches.`
      : `${matches.length} ${matches.length === 1 ? "match" : "matches"}.`;
  return (
    <section className="mt-6">
      <h2 className="m-0 text-[22px] leading-[1.3] font-bold break-words text-[var(--dg-color-text-primary)]">
        {`Results for "${typed}"`}
      </h2>
      <p
        role="status"
        className="m-0 mt-1 mb-5 text-[length:var(--dg-fs-body-sm)] text-[var(--dg-color-text-muted)]"
      >
        {count}
      </p>
      <ul className={`${LIST_CARD} m-0 list-none divide-y divide-[var(--dg-color-border)] p-0`}>
        {matches.slice(0, MAX_RESULTS).map(({ slug, section, context, title, excerpt }) => (
          <li key={`${slug}#${section ?? ""}`}>
            <a
              href={helpHref(slug, section)}
              onClick={onOpen}
              className={`flex flex-col gap-1 p-4 ${LINK_ROW}`}
            >
              <span className="text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-subtle)]">
                {context}
              </span>
              <span className="text-[length:var(--dg-fs-body)] font-semibold">{title}</span>
              {excerpt.length > 0 && (
                <span className="text-[length:var(--dg-fs-body-sm)] leading-normal text-[var(--dg-color-text-muted)]">
                  {excerpt.map((part, index) =>
                    part.isMatch ? (
                      <mark
                        key={index}
                        className="rounded-[2px] bg-[var(--dg-color-warning-border)] text-[var(--dg-color-text-primary)]"
                      >
                        {part.text}
                      </mark>
                    ) : (
                      part.text
                    ),
                  )}
                </span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HelpPageView({
  page,
  next,
  isMobile,
  onOpen,
}: {
  page: HelpPage;
  next?: HelpPage;
  isMobile: boolean;
  onOpen: OpenHelp;
}) {
  return (
    <article>
      {isMobile && (
        <a
          href="/help"
          onClick={onOpen}
          className="-mt-2.5 mb-1 inline-flex min-h-11 items-center gap-1 text-[length:var(--dg-fs-body-sm)] font-medium text-[var(--dg-type-navigation-color)] no-underline"
        >
          <ChevronLeft size={16} aria-hidden />
          Help
        </a>
      )}
      <h1 className={TITLE}>{page.title}</h1>
      <p className="m-0 mt-2 mb-6 text-[length:var(--dg-fs-title)] leading-normal text-[var(--dg-color-text-muted)]">
        {page.description}
      </p>
      <HelpArticle blocks={page.blocks} onOpen={onOpen} />
      {next && (
        <a
          href={helpHref(next.slug)}
          onClick={onOpen}
          className={`${LIST_CARD} mt-10 flex items-center justify-between gap-4 px-4 py-3.5 ${LINK_ROW}`}
        >
          <span>
            <span className="block text-[length:var(--dg-fs-caption)] text-[var(--dg-color-text-subtle)]">
              Next
            </span>
            <span className="mt-0.5 block text-[length:var(--dg-fs-body)] font-semibold">
              {next.title}
            </span>
          </span>
          <ChevronRight
            size={16}
            aria-hidden
            className="flex-none text-[var(--dg-color-text-subtle)]"
          />
        </a>
      )}
    </article>
  );
}

/** The page's sections, with the one being read marked in color, quieter than the title above. */
function OnThisPage({
  page,
  current,
  onOpen,
}: {
  page: HelpPage;
  current: string | null;
  onOpen: OpenHelp;
}) {
  const listRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!list || !link) return;
    // Only the list moves: scrollIntoView would move the page being read too.
    const top = link.offsetTop - ROOM_IN_LIST;
    const bottom = link.offsetTop + link.offsetHeight + ROOM_IN_LIST - list.clientHeight;
    if (list.scrollTop > top) list.scrollTop = top;
    else if (list.scrollTop < bottom) list.scrollTop = bottom;
  }, [current]);
  const sections = page.blocks.flatMap((block) =>
    block.type === "section" || block.type === "subsection" ? [block] : [],
  );
  if (sections.length < 2) return null;
  return (
    <nav
      ref={listRef}
      aria-label="On this page"
      className="sticky top-0 mt-2.5 hidden max-h-[calc(100vh-120px)] w-[200px] flex-none flex-col self-start overflow-y-auto pb-4 text-[length:var(--dg-fs-label)] leading-[1.4] lg:flex"
    >
      <span className="mb-2 font-semibold text-[var(--dg-color-text-primary)]">On this page</span>
      {sections.map(({ id, text, type }) => {
        const isCurrent = id === current;
        return (
          <a
            key={id}
            href={helpHref(page.slug, id)}
            onClick={onOpen}
            aria-current={isCurrent ? "location" : undefined}
            className={`border-l py-[5px] no-underline transition-colors ${type === "subsection" ? "pl-6" : "pl-3"} ${
              isCurrent
                ? "border-[var(--dg-color-brand)] text-[var(--dg-color-link)]"
                : "border-[var(--dg-color-border)] text-[var(--dg-color-text-muted)] hover:text-[var(--dg-color-text-primary)]"
            }`}
          >
            {text}
          </a>
        );
      })}
    </nav>
  );
}

function HelpContent() {
  const permissions = usePermissions();
  const isMobile = useMediaQuery(MOBILE);
  const asked = useSearchParams().get("page");
  const { data: groups, isError, refetch } = useQuery(helpQueryOptions(permissions));
  const [typed, setTyped] = useState("");
  const [section, setSection] = useState<{ id: string } | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const pages = useMemo(() => groups?.flatMap((group) => group.pages) ?? [], [groups]);
  const index = useMemo(() => indexHelp(groups ?? []), [groups]);
  const query = useDeferredValue(typed.trim());
  const matches = useMemo(() => (query.length > 1 ? searchHelp(index, query) : []), [index, query]);
  const isSearching = typed.trim().length > 1;
  const at = pages.findIndex(({ slug }) => slug === asked);
  const page = isSearching ? undefined : pages[at];

  /** Pages are already here, so opening one changes the address without a request. */
  const open: OpenHelp = (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const { href, hash } = event.currentTarget;
    if (href !== window.location.href) window.history.pushState(null, "", href);
    setTyped("");
    setSection({ id: hash.slice(1) });
  };

  const isHome = !page && !isSearching;

  const isLoaded = groups !== undefined;
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const id = section?.id ?? window.location.hash.slice(1);
    const heading = id ? document.getElementById(id) : null;
    if (heading && scroller.contains(heading)) heading.scrollIntoView();
    else scroller.scrollTop = 0;
  }, [asked, section, isLoaded, isSearching]);

  const current = useCurrentSection(scrollerRef, page, section);

  useEffect(() => {
    // Back and Forward follow the address, not the last link chosen.
    const follow = () => {
      setTyped("");
      setSection(null);
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  let content: ReactNode;
  if (isError && !groups) {
    content = (
      <EmptyState
        title="Help couldn't load"
        description="Check your connection, then try again."
        action={
          <Button type="button" className="dg-btn dg-btn-secondary" onClick={() => void refetch()}>
            Try again
          </Button>
        }
      />
    );
  } else if (!groups) {
    content = <ProgressBar loading />;
  } else if (page) {
    content = <HelpPageView page={page} next={pages[at + 1]} isMobile={isMobile} onOpen={open} />;
  } else {
    content = (
      <>
        <h1 className={`${TITLE} mb-5`}>Help</h1>
        <HelpSearch isLarge autoFocus={isSearching} value={typed} onChange={setTyped} />
        {isSearching ? (
          <SearchResults typed={typed.trim()} matches={matches} onOpen={open} />
        ) : (
          <>
            {asked && (
              <p className="m-0 mt-5 text-[length:var(--dg-fs-body-sm)] text-[var(--dg-color-text-muted)]">
                That help page isn&apos;t available to you.
              </p>
            )}
            <HelpHome groups={groups} isMobile={isMobile} onOpen={open} />
          </>
        )}
      </>
    );
  }

  return (
    <div className="relative flex h-[calc(100dvh-var(--dg-app-shell-header-height)-var(--dg-app-shell-notice-height))] min-w-0 flex-1 overflow-hidden">
      {!isMobile && (
        <aside className="flex w-64 flex-none flex-col border-r border-[var(--dg-color-border)] bg-[var(--dg-color-surface)]">
          {page && (
            <div className="px-3 pt-4">
              <HelpSearch value={typed} onChange={setTyped} />
            </div>
          )}
          {groups && <PageList groups={groups} current={page?.slug ?? null} onOpen={open} />}
        </aside>
      )}
      <div
        ref={scrollerRef}
        className="dg-own-scroll flex min-w-0 flex-1 items-start justify-center gap-12 px-[var(--dg-page-gutter)] pt-5 pb-10 md:px-8 md:pt-8 md:pb-16"
      >
        <main className={`${isHome ? "max-w-[960px]" : "max-w-[720px]"} min-w-0 flex-1`}>
          {content}
        </main>
        {page && !isMobile && <OnThisPage page={page} current={current} onOpen={open} />}
      </div>
    </div>
  );
}

export default function HelpPageContent() {
  return (
    <ProtectedRoute>
      <HelpContent />
    </ProtectedRoute>
  );
}
