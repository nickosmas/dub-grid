"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { MaybeHint } from "@/components/ui/hint";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { workingFacesLabel, type HomeWorkingPerson } from "./homeWhoIsWorkingModel";

const FACES = 3;
const FACE_SIZE = 26;

/**
 * "Who's working today", with the first faces and a count, opening the
 * Schedule on that day or period; the Home itself lists nobody (owner,
 * 2026-12-08).
 */
export function HomeWhoIsWorkingRow({
  title,
  people,
  href,
}: {
  title: string;
  people: readonly HomeWorkingPerson[];
  href: string;
}) {
  if (people.length === 0) return null;
  return (
    <Link
      data-testid="home-who-is-working"
      href={href}
      style={{
        alignItems: "center",
        background: "var(--dg-color-surface)",
        border: "1px solid var(--dg-color-border)",
        borderRadius: 12,
        boxSizing: "border-box",
        color: "var(--dg-color-text-primary)",
        display: "flex",
        gap: 12,
        maxWidth: "100%",
        padding: "12px 16px",
        textAlign: "left",
        textDecoration: "none",
        width: 440,
      }}
    >
      <TruncationHint content={title}>
        <span
          style={{
            flex: 1,
            fontSize: 14,
            fontWeight: 600,
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {title}
        </span>
      </TruncationHint>
      {/* Initials alone don't say who; the hint names the faces drawn. */}
      <MaybeHint content={workingFacesLabel(people, FACES)}>
        <span aria-hidden="true" style={{ display: "inline-flex", flexShrink: 0 }}>
          {people.slice(0, FACES).map((person, index) => (
            <span
              key={person.key}
              style={{
                borderRadius: "50%",
                boxShadow: "0 0 0 2px var(--dg-color-surface)",
                marginLeft: index === 0 ? 0 : -8,
              }}
            >
              <PersonAvatar
                name={person.name}
                person={{ id: person.key, userId: person.userId, avatarColor: person.avatarColor }}
                size={FACE_SIZE}
              />
            </span>
          ))}
        </span>
      </MaybeHint>
      <span
        className="dg-tabular-nums"
        style={{ color: "var(--dg-color-text-muted)", flexShrink: 0, fontSize: 13 }}
      >
        {people.length === 1 ? "1 person" : `${people.length} people`}
      </span>
      <ChevronRight
        aria-hidden="true"
        size={16}
        style={{ color: "var(--dg-color-text-muted)", flexShrink: 0 }}
      />
    </Link>
  );
}
