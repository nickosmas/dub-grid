"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  isPlatformStaffRole,
  PLATFORM_STAFF_ROLES,
  type PlatformAccess,
  type PlatformStaffRole,
  type PlatformTeamRole,
} from "@dubgrid/authz";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import CustomSelect from "@/components/CustomSelect";
import { EmptyState } from "@/components/EmptyState";
import { CheckboxChoices } from "@/components/ui/checkbox-choices";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { StatusPill } from "@/components/ui/status-pill";
import { Banner } from "@/components/ui/Banner";
import {
  changePlatformTeam,
  demoteGridmasterAccount,
  fetchPlatformTeam,
  forceLogoutGridmasterUser,
  promoteGridmasterAccount,
  resetGridmasterPersonTwoFactor,
  sendGridmasterPasswordReset,
  updateGridmasterAccountActivation,
} from "@/features/gridmaster/client";
import {
  TEAM_ROLE_DUTIES,
  TEAM_ROLE_LABELS,
  teamAccessLabel,
  teamMemberActions,
  teamMemberName,
  type PlatformTeamMember,
} from "@/features/gridmaster/team";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { AssignableOrganizationRole } from "@/types";
import { formatMoment } from "../person/person-format";
import { daysAgo, timeOf } from "./labels";
import { usePortal } from "./navigation";
import { FactRow, PortalCard, PortalFoot, PortalHeading } from "./PortalCard";
import { CellText, PortalTable, type TableColumn } from "./PortalTable";
import { SuccessionCard } from "./Succession";
import { usePortalOrganizations } from "./usePortalData";
import { useTeamAction } from "./useTeamAction";

const TEAM_ROLES: PlatformTeamRole[] = ["owner", "administrator", ...PLATFORM_STAFF_ROLES];

const roleOption = <T extends PlatformTeamRole>(role: T) => ({
  value: role,
  label: `${TEAM_ROLE_LABELS[role]}: ${TEAM_ROLE_DUTIES[role]}`,
});

type AccessLevel = "working" | "administrator" | "owner";

const LEVEL_OPTIONS: { value: AccessLevel; label: string }[] = [
  { value: "working", label: "One or more roles" },
  roleOption("administrator"),
  roleOption("owner"),
];

function levelOf(access: PlatformAccess): AccessLevel {
  if (access.includes("owner")) return "owner";
  return access.includes("administrator") ? "administrator" : "working";
}

const sameAccess = (left: PlatformAccess, right: PlatformAccess) =>
  left.length === right.length && left.every((role) => right.includes(role));

/** What someone will hold. Only an Owner is offered more than the working roles. */
function AccessPicker({
  value,
  onChange,
}: {
  value: PlatformAccess;
  onChange: (access: PlatformTeamRole[]) => void;
}) {
  const { can } = usePortal();
  const level = levelOf(value);
  const roles: readonly PlatformStaffRole[] = value.filter(isPlatformStaffRole);
  return (
    <>
      {can("team.administrators") ? (
        <CustomSelect
          ariaLabel="Access"
          value={level}
          options={LEVEL_OPTIONS}
          onChange={(next) => onChange(next === "working" ? [] : [next as PlatformTeamRole])}
        />
      ) : null}
      {level === "working" ? (
        <CheckboxChoices
          aria-label="Roles"
          items={PLATFORM_STAFF_ROLES.map(roleOption)}
          value={roles}
          onChange={onChange}
        />
      ) : null}
    </>
  );
}

type Dialog = "role" | "invite" | "reset" | "twoFactor" | "sessions" | "active" | "remove" | null;

function AddMember({ onClose }: { onClose: () => void }) {
  const team = useTeamAction();
  const [draft, setDraft] = useState({ firstName: "", lastName: "", email: "" });
  const [access, setAccess] = useState<PlatformTeamRole[]>([]);
  const asOwner = access.includes("owner");
  const complete =
    draft.email.trim() && (asOwner || (draft.firstName.trim() && draft.lastName.trim()));

  async function add() {
    if (!complete) {
      toast.error("Fill in every field.");
      return;
    }
    if (access.length === 0) {
      toast.error("Choose at least one role.");
      return;
    }
    const email = draft.email.trim();
    const added = await team.run(
      (accessToken): Promise<{ success: true; accountCreated?: boolean; emailSent?: boolean }> =>
        asOwner
          ? promoteGridmasterAccount(email, accessToken)
          : changePlatformTeam(
              {
                action: "add",
                email,
                access,
                firstName: draft.firstName.trim(),
                lastName: draft.lastName.trim(),
              },
              accessToken,
            ),
      (result) => {
        if (!result.accountCreated) return "Added to the team";
        if (result.emailSent) return `Added. We emailed ${email} an invitation.`;
        toast.error(
          `Added, but the email to ${email} didn't send. Open their page to send it again.`,
        );
        return null;
      },
      "Couldn't add them. Try again.",
    );
    if (added) onClose();
  }

  return (
    <>
      {!team.stepUpDialog ? (
        <ConfirmDialog
          title="Add someone to the team"
          message={
            <div className="flex flex-col gap-3">
              {asOwner ? (
                <span>An Owner must already have an account, and can remove any other Owner.</span>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    className="dg-input"
                    aria-label="First name"
                    placeholder="First name"
                    maxLength={100}
                    value={draft.firstName}
                    onChange={(event) => setDraft({ ...draft, firstName: event.target.value })}
                  />
                  <input
                    className="dg-input"
                    aria-label="Last name"
                    placeholder="Last name"
                    maxLength={100}
                    value={draft.lastName}
                    onChange={(event) => setDraft({ ...draft, lastName: event.target.value })}
                  />
                </div>
              )}
              <input
                className="dg-input"
                type="email"
                aria-label="Email"
                placeholder="Email"
                maxLength={320}
                value={draft.email}
                onChange={(event) => setDraft({ ...draft, email: event.target.value })}
              />
              <AccessPicker value={access} onChange={setAccess} />
            </div>
          }
          confirmLabel="Add to team"
          variant="info"
          isLoading={team.busy}
          onConfirm={add}
          onCancel={onClose}
          hasUnsavedChanges={Boolean(draft.email || draft.firstName || draft.lastName)}
        />
      ) : null}
      {team.stepUpDialog}
    </>
  );
}

function invitationState(until: string | null): string {
  if (!until) return "They haven't joined yet, and no invitation is waiting.";
  return new Date(until) > new Date()
    ? `They haven't joined yet. Their invitation works until ${formatMoment(until)}.`
    : "They haven't joined yet. Their invitation ran out.";
}

function MemberPage({ member }: { member: PlatformTeamMember }) {
  const { access: ownAccess, back, currentUserId } = usePortal();
  const team = useTeamAction();
  const organizations = usePortalOrganizations();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [access, setAccess] = useState<PlatformTeamRole[]>([...member.access]);
  const [reason, setReason] = useState("");
  const [nextOrg, setNextOrg] = useState("");
  const [nextOrgRole, setNextOrgRole] = useState<AssignableOrganizationRole>("user");
  const isOwner = member.access.includes("owner");
  const isYou = member.id === currentUserId;
  const name = teamMemberName(member);
  const allowed = teamMemberActions({ id: currentUserId, access: ownAccess }, member);
  const deactivated = Boolean(member.deactivatedAt);
  // An Owner had an account before becoming one, so only a password reset applies.
  const invited = !member.lastSignInAt && !isOwner;
  // Reactivating an Administrator takes an Owner, so another one is told first.
  const cannotUndo = !allowed.reactivate;
  const close = () => setDialog(null);
  const asking = team.stepUpDialog ? null : dialog;

  async function confirm<Result>(...args: Parameters<typeof team.run<Result>>) {
    if (await team.run(...args)) close();
  }

  return (
    <div className="flex max-w-[960px] flex-col gap-[18px]">
      <PortalHeading
        onBack={back}
        avatar={
          <PersonAvatar person={{ id: member.id, userId: member.id }} name={name} size={52} />
        }
        title={isYou ? "You" : name}
        subtitle={teamAccessLabel(member.access)}
      />
      {member.deactivatedAt ? (
        <Banner tone="warning">
          {allowed.reactivate
            ? "They cannot sign in until you reactivate them."
            : "They cannot sign in until an Owner reactivates them."}
        </Banner>
      ) : null}
      <PortalCard title="Account">
        <FactRow
          label={member.access.length > 1 ? "Roles" : "Role"}
          actions={
            isOwner || !allowed.manage ? null : (
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => {
                  setAccess([...member.access]);
                  setDialog("role");
                }}
              >
                Change access
              </Button>
            )
          }
        >
          {member.access.map((role) => (
            <span key={role} className="block">
              {TEAM_ROLE_LABELS[role]}
              <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
                {TEAM_ROLE_DUTIES[role]}
              </span>
            </span>
          ))}
        </FactRow>
        <FactRow label="Email">{member.email ?? "Not recorded"}</FactRow>
        <FactRow
          label={invited ? "Invitation" : "Password"}
          actions={
            member.email && !deactivated && (isYou || allowed.manage) ? (
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => setDialog(invited ? "invite" : "reset")}
              >
                {invited ? "Send new invitation" : "Send password reset"}
              </Button>
            ) : null
          }
        >
          {invited
            ? invitationState(member.invitedUntil)
            : isYou
              ? "You set it yourself"
              : "They set it themselves"}
        </FactRow>
        {allowed.manage ? (
          <FactRow
            label="Two-factor"
            actions={
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => setDialog("twoFactor")}
              >
                Reset two-factor
              </Button>
            }
          >
            Required for everyone on the team
          </FactRow>
        ) : null}
        <FactRow
          label="Last signed in"
          actions={
            allowed.manage ? (
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => setDialog("sessions")}
              >
                End all sessions
              </Button>
            ) : null
          }
        >
          {member.lastSignInAt ? formatMoment(member.lastSignInAt) : "Never"}
        </FactRow>
      </PortalCard>
      {(deactivated ? allowed.reactivate : allowed.deactivate) || allowed.manage ? (
        <PortalFoot>
          {(deactivated ? allowed.reactivate : allowed.deactivate) ? (
            <Button
              className={`dg-btn ${deactivated ? "dg-btn-primary" : allowed.manage ? "dg-btn-secondary" : "dg-btn-danger"}`}
              onClick={() => setDialog("active")}
            >
              {deactivated ? "Reactivate" : "Deactivate"}
            </Button>
          ) : null}
          {allowed.manage ? (
            <Button className="dg-btn dg-btn-danger" onClick={() => setDialog("remove")}>
              Remove from team
            </Button>
          ) : null}
        </PortalFoot>
      ) : null}

      {asking === "role" ? (
        <ConfirmDialog
          title={`Change what ${name} can do?`}
          message={
            <div className="flex flex-col gap-3">
              <span>They are signed out now, and the change applies when they sign in again.</span>
              <AccessPicker value={access} onChange={setAccess} />
            </div>
          }
          confirmLabel="Change access"
          variant="warning"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() => {
            if (sameAccess(access, member.access)) return close();
            if (access.length === 0) {
              toast.error("Choose at least one role.");
              return;
            }
            return confirm<unknown>(
              (accessToken) =>
                access.includes("owner")
                  ? promoteGridmasterAccount(member.email ?? "", accessToken)
                  : changePlatformTeam(
                      { action: "changeAccess", userId: member.id, access },
                      accessToken,
                    ),
              "Access changed",
              "Couldn't change their access. Try again.",
            );
          }}
        />
      ) : null}
      {asking === "invite" ? (
        <ConfirmDialog
          title={`Send a new invitation to ${member.email}?`}
          message="The link in any earlier invitation stops working."
          confirmLabel="Send invitation"
          variant="info"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() =>
            confirm(
              (accessToken) =>
                changePlatformTeam({ action: "invite", userId: member.id }, accessToken),
              (result) => {
                if (result.emailSent) return "Invitation sent";
                toast.error("The email didn't send. Try again.");
                return null;
              },
              "Couldn't send that invitation. Try again.",
            )
          }
        />
      ) : null}
      {asking === "reset" ? (
        <ConfirmDialog
          title={`Send a password reset email to ${member.email}?`}
          confirmLabel="Send reset email"
          variant="info"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() =>
            confirm(
              (accessToken) => sendGridmasterPasswordReset(member.email ?? "", accessToken),
              "Password reset email sent",
              "Couldn't send that password reset.",
            )
          }
        />
      ) : null}
      {asking === "twoFactor" ? (
        <ConfirmDialog
          title={`Reset two-factor for ${name}?`}
          message={
            <div className="flex flex-col gap-3">
              <span>
                Confirm by phone or in person that they asked for this. They are signed out now and
                set up two-factor again when they sign in.
              </span>
              <input
                className="dg-input"
                aria-label="Reason"
                placeholder="Reason"
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          }
          confirmLabel="Reset two-factor"
          variant="danger"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() => {
            if (!reason.trim()) {
              toast.error("Give a reason. It is recorded in the activity log.");
              return;
            }
            return confirm(
              (accessToken) =>
                resetGridmasterPersonTwoFactor(member.id, reason.trim(), accessToken),
              "Two-factor reset",
              "Couldn't reset their two-factor. Try again.",
            );
          }}
        />
      ) : null}
      {asking === "sessions" ? (
        <ConfirmDialog
          title={`End every session for ${name}?`}
          message="They need to sign in again."
          confirmLabel="End all sessions"
          variant="danger"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() =>
            confirm(
              (accessToken) => forceLogoutGridmasterUser(member.id, accessToken),
              "Sessions ended",
              "Couldn't end their sessions. Try again.",
            )
          }
        />
      ) : null}
      {asking === "active" ? (
        <ConfirmDialog
          title={member.deactivatedAt ? `Reactivate ${name}?` : `Deactivate ${name}?`}
          message={
            member.deactivatedAt
              ? "They can sign in again."
              : cannotUndo
                ? "They cannot sign in until an Owner reactivates them. You can't undo this."
                : "They cannot sign in until you reactivate them."
          }
          confirmLabel={member.deactivatedAt ? "Reactivate" : "Deactivate"}
          variant={member.deactivatedAt ? "info" : "danger"}
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() => {
            const active = Boolean(member.deactivatedAt);
            return confirm(
              (accessToken) =>
                isOwner
                  ? updateGridmasterAccountActivation(
                      { userId: member.id, deactivate: !active },
                      accessToken,
                    )
                  : changePlatformTeam(
                      { action: "setActive", userId: member.id, active },
                      accessToken,
                    ),
              active ? "Reactivated" : "Deactivated",
              "The action could not be completed. Try again.",
            );
          }}
        />
      ) : null}
      {asking === "remove" ? (
        <ConfirmDialog
          title={`Remove ${name} from the team?`}
          message={
            isOwner ? (
              <div className="flex flex-col gap-3">
                <span>They lose access to Gridmaster and join an organization instead.</span>
                <CustomSelect
                  ariaLabel="Organization"
                  value={nextOrg}
                  placeholder="Choose an organization"
                  options={(organizations.data ?? []).map((org) => ({
                    value: org.id,
                    label: org.name,
                  }))}
                  onChange={setNextOrg}
                />
                <CustomSelect
                  ariaLabel="Access role"
                  value={nextOrgRole}
                  options={[
                    { value: "user", label: "User" },
                    { value: "admin", label: "Admin" },
                  ]}
                  onChange={(next) => setNextOrgRole(next as AssignableOrganizationRole)}
                />
              </div>
            ) : (
              "They permanently lose access to Gridmaster."
            )
          }
          confirmLabel="Remove from team"
          variant="danger"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={async () => {
            if (isOwner && !nextOrg) {
              toast.error("Choose an organization.");
              return;
            }
            const removed = await team.run(
              (accessToken) =>
                isOwner
                  ? demoteGridmasterAccount(
                      { userId: member.id, orgId: nextOrg, orgRole: nextOrgRole },
                      accessToken,
                    )
                  : changePlatformTeam({ action: "remove", userId: member.id }, accessToken),
              "Removed from the team",
              "Couldn't remove them. Try again.",
            );
            if (removed) back();
          }}
        />
      ) : null}
      {team.stepUpDialog}
    </div>
  );
}

function memberColumns(currentUserId: string | null): TableColumn<PlatformTeamMember>[] {
  return [
    {
      id: "name",
      label: "Name",
      cell: (member) => (
        <span className="flex items-center gap-2.5">
          <PersonAvatar
            person={{ id: member.id, userId: member.id }}
            name={teamMemberName(member)}
            size={28}
          />
          <CellText
            title={member.id === currentUserId ? "You" : teamMemberName(member)}
            detail={member.email}
          />
        </span>
      ),
      sortBy: teamMemberName,
    },
    {
      id: "role",
      label: "Role",
      cell: (member) => (
        <CellText
          title={teamAccessLabel(member.access)}
          detail={member.access.length === 1 ? TEAM_ROLE_DUTIES[member.access[0]!] : undefined}
        />
      ),
      sortBy: (member) => TEAM_ROLES.indexOf(member.access[0]!),
    },
    {
      id: "state",
      label: "Status",
      cell: (member) =>
        member.deactivatedAt ? (
          <StatusPill tone="danger">Deactivated</StatusPill>
        ) : !member.lastSignInAt ? (
          <StatusPill tone="neutral">Invited</StatusPill>
        ) : (
          <StatusPill tone="success">Active</StatusPill>
        ),
      sortBy: (member) => (member.deactivatedAt ? 2 : member.lastSignInAt ? 0 : 1),
      from: "sm",
    },
    {
      id: "signin",
      label: "Last sign-in",
      cell: (member) => daysAgo(member.lastSignInAt),
      sortBy: (member) => timeOf(member.lastSignInAt),
      startsDescending: true,
      from: "md",
    },
  ];
}

/** Everyone who works on DubGrid, and what each of them can do. */
export default function PortalTeam({ memberId }: { memberId?: string }) {
  const { go, back, can, currentUserId } = usePortal();
  const [adding, setAdding] = useState(false);
  const teamQuery = useQuery({
    queryKey: queryKeys.gridmaster.team(),
    queryFn: () => fetchPlatformTeam().then((result) => result.members),
    staleTime: 30_000,
  });
  const members = teamQuery.data ?? [];

  if (memberId && teamQuery.data) {
    const member = members.find((entry) => entry.id === memberId);
    if (member) return <MemberPage key={member.id} member={member} />;
    return (
      <EmptyState
        title="This person is no longer on the team"
        action={
          <Button className="dg-btn dg-btn-secondary" onClick={back}>
            Back to Team
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        title="Team"
        subtitle={
          can("team.administrators")
            ? "Administrators can manage everyone except Owners and other Administrators."
            : "Only an Owner can add or change Administrators."
        }
        actions={
          <Button className="dg-btn dg-btn-primary" onClick={() => setAdding(true)}>
            Add someone
          </Button>
        }
      />
      {teamQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(teamQuery.error, "Couldn't load the team. Try again.")}
        </Banner>
      ) : null}
      <PortalTable
        label="Team"
        one="person"
        many="people"
        columns={memberColumns(currentUserId)}
        rows={members}
        rowKey={(member) => member.id}
        onOpen={(member) => () => go({ page: "team", memberId: member.id })}
        loading={teamQuery.isLoading}
        startSort={{ id: "role", direction: "asc" }}
        searchLabel="Name or email"
        searchOf={(member) => [teamMemberName(member), member.email]}
        filters={[
          {
            id: "role",
            label: "Role",
            options: TEAM_ROLES.filter((role) =>
              members.some((member) => member.access.includes(role)),
            ).map((role) => ({ value: role, label: TEAM_ROLE_LABELS[role] })),
            read: (member) => member.access,
          },
        ]}
        empty="Nobody is on the team"
      />
      <SuccessionCard members={members} />
      {adding ? <AddMember onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
