"use client";

import { useState } from "react";
import type { RecentOrganization } from "@/lib/recent-organizations";

/** Shown before Show all; enough for the one or two most people have. */
export const COLLAPSED_COUNT = 3;
/** Past this many, the opened list gets a filter. */
export const FILTER_FROM = 6;

export function matchesOrganization(org: RecentOrganization, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || org.name.toLowerCase().includes(q) || org.slug.includes(q);
}

/**
 * The organizations this browser has signed in to, newest first. Three show
 * until Show all opens the rest, which scroll inside the card, so the sign-in
 * page never grows past the fold however many there are.
 */
export function OrganizationChoices({
  organizations,
  baseDomain,
  onChoose,
  onForget,
}: {
  organizations: RecentOrganization[];
  baseDomain: string;
  onChoose: (slug: string) => void;
  onForget: (slug: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const collapsible = organizations.length > COLLAPSED_COUNT;
  const open = showAll || !collapsible;
  const filterable = open && organizations.length >= FILTER_FROM;
  const shown = !open
    ? organizations.slice(0, COLLAPSED_COUNT)
    : filterable
      ? organizations.filter((org) => matchesOrganization(org, query))
      : organizations;

  return (
    <>
      {filterable && (
        <input
          type="search"
          className="dg-auth-input dg-org-choices__filter"
          placeholder="Find an organization"
          aria-label="Find an organization"
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && shown.length === 1) {
              event.preventDefault();
              onChoose(shown[0]!.slug);
            }
          }}
        />
      )}
      <div className={`dg-org-choices${open && collapsible ? " dg-org-choices--scroll" : ""}`}>
        {shown.length > 0 ? (
          <ul className="dg-org-choices__list" aria-label="Your organizations">
            {shown.map((org) => (
              <li key={org.slug} className="dg-org-choices__row">
                <button
                  type="button"
                  className="dg-org-choices__choose"
                  onClick={() => onChoose(org.slug)}
                >
                  <span className="dg-org-choices__name">{org.name}</span>
                  <span className="dg-org-choices__domain">
                    {org.slug}.{baseDomain}
                  </span>
                </button>
                <button
                  type="button"
                  className="dg-btn dg-btn-ghost dg-btn-sm dg-org-choices__forget"
                  aria-label={`Forget ${org.name}`}
                  onClick={() => onForget(org.slug)}
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="dg-org-choices__empty" role="status">
            None of your organizations match &ldquo;{query.trim()}&rdquo;.
            <br />
            Try its domain instead.
          </p>
        )}
        {!open && (
          <button
            type="button"
            className="dg-org-choices__show-all"
            onClick={() => setShowAll(true)}
          >
            Show all {organizations.length} organizations
          </button>
        )}
      </div>
    </>
  );
}
