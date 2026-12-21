"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AVATAR_STACK_MAX_FACES } from "@dubgrid/design-tokens";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { MaybeHint } from "@/components/ui/hint";
import { TruncationHint } from "@/components/ui/truncation-hint";
import { workingFacesLabel, type HomeWorkingPerson } from "./homeWhoIsWorkingModel";

const FACE_SIZE = 26;

/**
 * "Who's working today", with the first faces and a count, opening the
 * Schedule on that day or period; the Home itself lists nobody (owner,
 * 2026-12-08). The stack's "+N" is the count (owner, 2026-12-20).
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
      aria-label={`${title}, ${people.length === 1 ? "1 person" : `${people.length} people`}`}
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
      <MaybeHint content={workingFacesLabel(people, AVATAR_STACK_MAX_FACES)}>
        <span style={{ display: "inline-flex", flexShrink: 0 }}>
          <AvatarStack
            people={people.map((person) => ({
              id: person.key,
              userId: person.userId,
              name: person.name,
              avatarColor: person.avatarColor,
            }))}
            size={FACE_SIZE}
          />
        </span>
      </MaybeHint>
      <ChevronRight
        aria-hidden="true"
        size={16}
        style={{ color: "var(--dg-color-text-muted)", flexShrink: 0 }}
      />
    </Link>
  );
}
