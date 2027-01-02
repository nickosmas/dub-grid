"use client";

import type { ReactNode } from "react";
import {
  ORG_ROLE_LABELS,
  describeEmploymentStatus,
  describePlannedChangeInFull,
  formatReturnDate,
  singularLabelNoun,
} from "@dubgrid/domain";
import { certificationHolderWords } from "@/lib/organization-words";
import { AVATAR_PALETTE_SIZE, getAvatarTone } from "@dubgrid/design-tokens";
import { Button } from "@/components/Button";
import { MaybeHint } from "@/components/ui/hint";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { getCertAbbr, getEmployeeDisplayName } from "@/lib/utils";
import type { NamedItem, OrganizationRole } from "@/types";
import type { AccessCounts, AwayEntry, ScheduleStats, TeamStats } from "./directory-stats";
import { STAFF_ACCOUNT_STATE_LABELS, type StaffAccountState } from "./staff-account-state";
import type { CertificationChoice, EmploymentType } from "./useStaffFilters";

const MAX_AWAY_PEOPLE = 3;
/** Two columns of three, so the card stays as short as the ones beside it. */
const MAX_CERTIFICATION_ROWS = 6;
const MAX_TEAM_ROWS = 4;

/** Steps through the staff palette far enough that neighbors never look alike. */
function certificationColor(index: number): string {
  return getAvatarTone("", false, (12 + index * 7) % AVATAR_PALETTE_SIZE).backgroundColor;
}

function StatCard({
  title,
  headline,
  children,
  "data-tour": dataTour,
}: {
  title: string;
  headline: ReactNode;
  children: ReactNode;
  "data-tour"?: string;
}) {
  return (
    <section data-stat-card data-tour={dataTour} aria-label={title} className="dg-stat-card">
      <h2 className="dg-type-field-title">{title}</h2>
      {headline}
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Headline({
  count,
  phrase,
  isPressed,
  onClick,
}: {
  count: number;
  phrase: string;
  isPressed?: boolean;
  /** Present when the number is a count the list can be narrowed to. */
  onClick?: () => void;
}) {
  const text = (
    <>
      <span className="dg-stat-number dg-tabular-nums">{count}</span>{" "}
      <span className="dg-stat-phrase dg-tabular-nums">{phrase}</span>
    </>
  );
  if (!onClick) return <p className="dg-stat-headline">{text}</p>;
  return (
    <Button
      type="button"
      aria-pressed={isPressed}
      onClick={onClick}
      className="dg-stat-headline dg-stat-headline--button"
    >
      {text}
    </Button>
  );
}

function StatRow({
  label,
  count,
  fullName,
  color,
  isPressed,
  isDisabled = false,
  onClick,
}: {
  label: string;
  count: number;
  fullName?: string | null;
  color?: string;
  isPressed: boolean;
  isDisabled?: boolean;
  onClick: () => void;
}) {
  return (
    <MaybeHint content={fullName && fullName !== label ? fullName : null}>
      <Button
        type="button"
        aria-label={`${label}, ${count} ${count === 1 ? "person" : "people"}`}
        aria-pressed={isPressed}
        disabled={isDisabled}
        onClick={onClick}
        className={`dg-stat-row ${count === 0 ? "dg-stat-row--zero" : ""}`}
      >
        {color ? (
          <span aria-hidden="true" className="dg-stat-dot" style={{ background: color }} />
        ) : null}
        <span className="min-w-0 truncate">{label}</span>
        <span className="dg-tabular-nums ml-auto pl-2">{count}</span>
      </Button>
    </MaybeHint>
  );
}

/** Opens the filters, where every choice is. */
function MoreRow({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <Button
      type="button"
      aria-label={`${count} more in Filter`}
      onClick={onClick}
      className="dg-stat-row dg-stat-row--more dg-tabular-nums"
    >
      {count} more
    </Button>
  );
}

const ACCESS_ROWS: readonly StaffAccountState[] = ["invited", "not_invited", "no_email"];

function AccessCard({
  counts,
  total,
  isReady,
  isPressed,
  onToggle,
}: {
  counts: AccessCounts;
  total: number;
  /** False until invitations load, when nobody can be called Not invited yet. */
  isReady: boolean;
  isPressed: (state: StaffAccountState) => boolean;
  onToggle: (state: StaffAccountState) => void;
}) {
  return (
    <StatCard
      title="App access"
      headline={
        <Headline
          count={counts.linked}
          phrase={`of ${total} ${total === 1 ? "has" : "have"} joined`}
          isPressed={isPressed("linked")}
          onClick={() => onToggle("linked")}
        />
      }
    >
      {isReady ? (
        ACCESS_ROWS.map((state) => (
          <StatRow
            key={state}
            label={STAFF_ACCOUNT_STATE_LABELS[state]}
            count={counts[state]}
            isPressed={isPressed(state)}
            onClick={() => onToggle(state)}
          />
        ))
      ) : (
        <div className="space-y-3 py-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-full" />
        </div>
      )}
    </StatCard>
  );
}

function AwayRow({ entry, onOpen }: { entry: AwayEntry; onOpen: () => void }) {
  const { employee, startsOn, returnsOn } = entry;
  const name = getEmployeeDisplayName(employee);
  const when = startsOn
    ? `From ${formatReturnDate(startsOn)}`
    : returnsOn
      ? `Back ${formatReturnDate(returnsOn)}`
      : "Now";
  const inFull = startsOn
    ? describePlannedChangeInFull(employee)
    : describeEmploymentStatus("inactive", returnsOn);
  return (
    <MaybeHint content={inFull}>
      <Button
        type="button"
        aria-label={`${name}, ${when}`}
        onClick={onOpen}
        className="dg-stat-row"
      >
        <PersonAvatar person={{ ...employee, fullName: name }} name={name} size={20} />
        <span className="min-w-0 truncate">{name}</span>
        <span className="dg-stat-when dg-tabular-nums ml-auto pl-2">{when}</span>
      </Button>
    </MaybeHint>
  );
}

export interface ScheduleStatCardsProps {
  stats: ScheduleStats;
  certifications: NamedItem[];
  certificationLabel: string;
  /** Account state is for the viewers the table shows it to. */
  showAccess: boolean;
  isAccessReady: boolean;
  isEmploymentPressed: (type: EmploymentType) => boolean;
  onToggleEmployment: (type: EmploymentType) => void;
  isCertificationPressed: (choice: CertificationChoice) => boolean;
  onToggleCertification: (choice: CertificationChoice) => void;
  isAccessPressed: (state: StaffAccountState) => boolean;
  onToggleAccess: (state: StaffAccountState) => void;
  isAwayPressed: boolean;
  onToggleAway: () => void;
  onOpenPerson: (employeeId: string) => void;
  onShowFilters: () => void;
}

/** The On the schedule tab's counts. Every one narrows the list under it. */
export function ScheduleStatCards({
  stats,
  certifications,
  certificationLabel,
  showAccess,
  isAccessReady,
  isEmploymentPressed,
  onToggleEmployment,
  isCertificationPressed,
  onToggleCertification,
  isAccessPressed,
  onToggleAccess,
  isAwayPressed,
  onToggleAway,
  onOpenPerson,
  onShowFilters,
}: ScheduleStatCardsProps) {
  const holderWords = certificationHolderWords(certificationLabel);
  const certificationRows = stats.certifications.map(({ certificationId, count }, index) => {
    const certification = certifications.find(({ id }) => id === certificationId);
    return {
      id: certificationId,
      count,
      color: certificationColor(index),
      label: certification
        ? getCertAbbr(certification.id, certifications, true) || certification.name
        : "Archived",
      fullName:
        certification?.name ?? `Holders of an archived ${singularLabelNoun(certificationLabel)}`,
    };
  });
  // Only what someone holds; "Not certified" and "N more" keep a place each.
  const heldRows = certificationRows.filter(({ count }) => count > 0);
  const shownRows =
    heldRows.length < MAX_CERTIFICATION_ROWS
      ? heldRows
      : heldRows.slice(0, MAX_CERTIFICATION_ROWS - 2);
  const hiddenCertifications = heldRows.length - shownRows.length;
  const awayPhrase = stats.awayPlanned > 0 ? `away now, ${stats.awayPlanned} planned` : "away now";
  const hiddenAway = stats.away.length - MAX_AWAY_PEOPLE;

  return (
    <div className="grid dg-stat-cards" data-testid="directory-stat-cards">
      <StatCard
        title="Can be scheduled"
        headline={<Headline count={stats.total} phrase="active staff" />}
      >
        <StatRow
          label="Full-time"
          count={stats.fullTime}
          isPressed={isEmploymentPressed("full_time")}
          onClick={() => onToggleEmployment("full_time")}
        />
        <StatRow
          label="Part-time"
          count={stats.partTime}
          isPressed={isEmploymentPressed("part_time")}
          onClick={() => onToggleEmployment("part_time")}
        />
      </StatCard>

      {certificationRows.length > 0 && (
        <StatCard
          title={certificationLabel}
          data-tour="people-certifications"
          headline={
            <Headline
              count={stats.certified}
              phrase={holderWords.countPhrase(stats.total)}
              isPressed={isCertificationPressed("any")}
              onClick={() => onToggleCertification("any")}
            />
          }
        >
          {stats.total > 0 && (
            <div aria-hidden="true" className="dg-stat-bar">
              {certificationRows.map((row) =>
                row.count > 0 ? (
                  <span key={row.id} style={{ flexGrow: row.count, background: row.color }} />
                ) : null,
              )}
              {stats.uncertified > 0 && (
                <span className="dg-stat-rest" style={{ flexGrow: stats.uncertified }} />
              )}
            </div>
          )}
          <div className="dg-stat-certifications">
            {shownRows.map((row) => {
              const choice = row.id;
              return (
                <StatRow
                  key={choice}
                  label={row.label}
                  fullName={row.fullName}
                  count={row.count}
                  color={row.color}
                  isPressed={choice !== "archived" && isCertificationPressed(choice)}
                  isDisabled={choice === "archived"}
                  onClick={() => {
                    if (choice !== "archived") onToggleCertification(choice);
                  }}
                />
              );
            })}
            <StatRow
              label={holderWords.none}
              count={stats.uncertified}
              color="var(--dg-color-border-strong)"
              isPressed={isCertificationPressed("none")}
              onClick={() => onToggleCertification("none")}
            />
            {hiddenCertifications > 0 && (
              <MoreRow count={hiddenCertifications} onClick={onShowFilters} />
            )}
          </div>
        </StatCard>
      )}

      <StatCard title="Away" headline={<Headline count={stats.awayNow} phrase={awayPhrase} />}>
        {stats.away.length === 0 && (
          <p className="dg-stat-note">No one is away or has time away planned.</p>
        )}
        {stats.away.slice(0, MAX_AWAY_PEOPLE).map((entry) => (
          <AwayRow
            key={entry.employee.id}
            entry={entry}
            onOpen={() => onOpenPerson(entry.employee.id)}
          />
        ))}
        {stats.awayNow > MAX_AWAY_PEOPLE ? (
          <Button
            type="button"
            aria-pressed={isAwayPressed}
            onClick={onToggleAway}
            className="dg-stat-row dg-stat-row--more"
          >
            Show all {stats.awayNow} away now
          </Button>
        ) : hiddenAway > 0 ? (
          <p className="dg-stat-note dg-tabular-nums">{hiddenAway} more planned</p>
        ) : null}
      </StatCard>

      {showAccess && (
        <AccessCard
          counts={stats.access}
          total={stats.total}
          isReady={isAccessReady}
          isPressed={isAccessPressed}
          onToggle={onToggleAccess}
        />
      )}
    </div>
  );
}

export interface TeamStatCardsProps {
  stats: TeamStats;
  title: string;
  showAccess: boolean;
  selectedTeamId: number | null;
  onToggleTeam: (id: number) => void;
  isRolePressed: (role: OrganizationRole) => boolean;
  onToggleRole: (role: OrganizationRole) => void;
  isAccessPressed: (state: StaffAccountState) => boolean;
  onToggleAccess: (state: StaffAccountState) => void;
}

/** The Administrative teams tab's counts. */
export function TeamStatCards({
  stats,
  title,
  showAccess,
  selectedTeamId,
  onToggleTeam,
  isRolePressed,
  onToggleRole,
  isAccessPressed,
  onToggleAccess,
}: TeamStatCardsProps) {
  const staffedTeams = stats.teams.filter(({ count }) => count > 0);
  const shownTeams =
    staffedTeams.length <= MAX_TEAM_ROWS ? staffedTeams : staffedTeams.slice(0, MAX_TEAM_ROWS - 1);
  const hiddenTeams = staffedTeams.length - shownTeams.length;
  const superAdmins = stats.roles.find(({ role }) => role === "super_admin")?.count ?? 0;
  return (
    <div className="grid dg-stat-cards dg-stat-cards--teams" data-testid="directory-stat-cards">
      <StatCard
        title={title}
        headline={
          <Headline
            count={stats.total}
            phrase={stats.total === 1 ? "person on a team" : "people on a team"}
          />
        }
      >
        {shownTeams.map((team) => (
          <StatRow
            key={team.id}
            label={team.name}
            count={team.count}
            isPressed={selectedTeamId === team.id}
            onClick={() => onToggleTeam(team.id)}
          />
        ))}
        {/* Every team is a tab right above the table. */}
        {hiddenTeams > 0 && (
          <p className="dg-stat-note dg-tabular-nums">{hiddenTeams} more above the list</p>
        )}
      </StatCard>

      <StatCard
        title="Access roles"
        headline={
          <Headline
            count={superAdmins}
            phrase={`of ${stats.total} ${superAdmins === 1 ? "is a Super Admin" : "are Super Admins"}`}
          />
        }
      >
        {stats.roles.map(({ role, count }) => (
          <StatRow
            key={role}
            label={ORG_ROLE_LABELS[role]}
            count={count}
            isPressed={isRolePressed(role)}
            onClick={() => onToggleRole(role)}
          />
        ))}
      </StatCard>

      {showAccess && (
        <AccessCard
          counts={stats.access}
          total={stats.total}
          isReady
          isPressed={isAccessPressed}
          onToggle={onToggleAccess}
        />
      )}
    </div>
  );
}
