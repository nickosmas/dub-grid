"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  numberWord,
  parseLocalDateKey,
  workLimitSentences,
  type WorkLimitPerson,
} from "@dubgrid/schedule-core";
import { formatCoverageNumber } from "@/components/coverage-check/coverage-check-text";
import { BannerIcon } from "@/components/ui/Banner";
import { PersonAvatar, type AvatarPerson } from "@/components/ui/person-avatar";

const PEOPLE_SHOWN = 5;

export interface WorkLimitWords {
  /** The viewer is "You". */
  personName: (employeeId: string) => string;
  personAvatar?: (employeeId: string) => AvatarPerson;
}

/** "One person to check", "12 people to check". */
export function workLimitTitle(count: number): string {
  const word = numberWord(count);
  return `${word[0].toUpperCase()}${word.slice(1)} ${count === 1 ? "person" : "people"} to check`;
}

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const FULL_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

/** Each day's hours, a row of seven for each week. */
function DayHours({ name, days }: { name: string; days: WorkLimitPerson["days"] }) {
  return (
    <ol
      aria-label={name === "You" ? "Your days" : `${name}'s days`}
      className="dg-tabular-nums m-0 grid list-none grid-cols-7 gap-x-1 gap-y-2 p-0 pb-2.5 pt-0.5"
    >
      {days.map(({ dateKey, hours }) => {
        const date = parseLocalDateKey(dateKey);
        // A job with no set hours is still a day worked.
        const shown = hours == null ? "Off" : hours > 0 ? `${formatCoverageNumber(hours)} h` : "On";
        const spoken =
          hours == null ? "off" : hours > 0 ? `${formatCoverageNumber(hours)} hours` : "working";
        return (
          <li key={dateKey} className="flex min-w-0 flex-col items-center gap-1">
            <span className="sr-only">{`${FULL_DATE.format(date)}: ${spoken}`}</span>
            <span
              aria-hidden
              className="whitespace-nowrap text-[length:var(--dg-fs-caption)] leading-none text-[var(--dg-color-text-muted)]"
            >
              {WEEKDAY.format(date).slice(0, 2)} {date.getDate()}
            </span>
            <span
              aria-hidden
              className={`flex h-8 w-full items-center justify-center whitespace-nowrap rounded-[var(--dg-radius-sm)] border border-[var(--dg-color-banner-warning-border)] text-[length:var(--dg-fs-caption)] ${
                hours == null
                  ? "border-dashed text-[var(--dg-color-text-muted)]"
                  : "bg-[var(--dg-color-surface)] font-semibold"
              }`}
            >
              {shown}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function PersonRow({ person, words }: { person: WorkLimitPerson; words: WorkLimitWords }) {
  const [open, setOpen] = useState(false);
  const name = words.personName(person.employeeId);
  const [first] = workLimitSentences(person.breaks, name === "You");
  if (!first) return null;
  // "They go into overtime." takes the same verbs as "You go".
  const rest = workLimitSentences(person.breaks, true).slice(1);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[var(--dg-radius-sm)] border-0 bg-transparent px-0 py-1.5 text-left text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dg-color-brand)]"
      >
        <PersonAvatar
          person={words.personAvatar?.(person.employeeId) ?? { id: person.employeeId }}
          name={name}
          size={28}
        />
        <span className="flex min-w-0 flex-1 flex-col whitespace-normal">
          <span>
            <span className="font-semibold">{name}</span> {first.does}
          </span>
          <span className="dg-tabular-nums text-[var(--dg-color-text-muted)]">{first.when}</span>
          {rest.map(({ does, when }) => (
            <span key={does} className="flex flex-col">
              <span>
                {name === "You" ? "You" : "They"} {does}
              </span>
              <span className="dg-tabular-nums text-[var(--dg-color-text-muted)]">{when}</span>
            </span>
          ))}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open ? <DayHours name={name} days={person.days} /> : null}
    </li>
  );
}

/**
 * Everyone a change leaves past 40 hours or five days: one amber box, a row
 * each, and their week on request. It warns and never blocks.
 */
export function WorkLimitBox({
  people,
  words,
}: {
  people: ReadonlyArray<WorkLimitPerson>;
  words: WorkLimitWords;
}) {
  const [showAll, setShowAll] = useState(false);
  if (people.length === 0) return null;
  const sorted = [...people].sort((a, b) =>
    words.personName(a.employeeId).localeCompare(words.personName(b.employeeId)),
  );
  const shown = showAll ? sorted : sorted.slice(0, PEOPLE_SHOWN);
  return (
    <section
      aria-label="Work limits"
      className="rounded-[var(--dg-btn-radius)] border border-[var(--dg-color-banner-warning-border)] bg-[var(--dg-color-banner-warning-bg)] px-[13px] pb-3 pt-3 text-[13px] font-normal leading-[1.45] text-[var(--dg-color-text-primary)]"
    >
      <div className="mb-1 flex items-center gap-2.5">
        <BannerIcon tone="warning" />
        <span className="font-semibold">{workLimitTitle(people.length)}</span>
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {shown.map((person) => (
          <PersonRow key={person.employeeId} person={person} words={words} />
        ))}
      </ul>
      {people.length > PEOPLE_SHOWN ? (
        <button
          type="button"
          className="dg-cc-show-all"
          aria-expanded={showAll}
          onClick={() => setShowAll((current) => !current)}
        >
          {showAll ? "Show fewer" : `Show all ${people.length}`}
        </button>
      ) : null}
    </section>
  );
}
