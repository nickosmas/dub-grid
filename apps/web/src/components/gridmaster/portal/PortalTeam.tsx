"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PLATFORM_STAFF_ROLES, type PlatformTeamRole } from "@dubgrid/authz";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import CustomSelect from "@/components/CustomSelect";
import { EmptyState } from "@/components/EmptyState";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Banner } from "@/components/ui/Banner";
import { requireCredentialAssurance } from "@/features/account/client";
import {
  changePlatformTeam,
  demoteGridmasterAccount,
  fetchPlatformTeam,
  forceLogoutGridmasterUser,
  promoteGridmasterAccount,
  sendGridmasterPasswordReset,
  updateGridmasterAccountActivation,
} from "@/features/gridmaster/client";
import {
  TEAM_ROLE_DUTIES,
  TEAM_ROLE_LABELS,
  teamMemberName,
  type PlatformTeamMember,
} from "@/features/gridmaster/team";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import type { AssignableOrganizationRole } from "@/types";
import { formatMoment } from "../person/person-format";
import { usePortal } from "./navigation";
import {
  FactRow,
  PortalCard,
  PortalFoot,
  PortalHeading,
  PortalLoadingRows,
  PortalRow,
} from "./PortalCard";
import { usePortalOrganizations } from "./usePortalData";

const ROLE_OPTIONS = (["owner", ...PLATFORM_STAFF_ROLES] as PlatformTeamRole[]).map((role) => ({
  value: role,
  label: `${TEAM_ROLE_LABELS[role]}: ${TEAM_ROLE_DUTIES[role]}`,
}));

type Dialog = "role" | "reset" | "sessions" | "active" | "remove" | null;

/** Runs a team change with fresh proof, then refreshes the list. */
function useTeamAction() {
  const queryClient = useQueryClient();
  const stepUp = useStepUpAction();
  const [busy, setBusy] = useState(false);

  async function run(
    action: (accessToken: string) => Promise<unknown>,
    success: string,
    failure: string,
  ): Promise<boolean> {
    setBusy(true);
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await action(accessToken);
      });
      if (!completed) return false;
      toast.success(success);
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.team() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.auditAll() });
      return true;
    } catch (error) {
      toast.error(formatClientErrorMessage(error, failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { run, busy, stepUpDialog: stepUp.dialog };
}

function AddMember({ onClose }: { onClose: () => void }) {
  const team = useTeamAction();
  const [draft, setDraft] = useState({ firstName: "", lastName: "", email: "" });
  const [role, setRole] = useState<PlatformTeamRole>("support");
  const complete =
    draft.email.trim() && (role === "owner" || (draft.firstName.trim() && draft.lastName.trim()));

  async function add() {
    if (!complete) {
      toast.error("Fill in every field.");
      return;
    }
    const email = draft.email.trim();
    const added = await team.run(
      (accessToken) =>
        role === "owner"
          ? promoteGridmasterAccount(email, accessToken)
          : changePlatformTeam(
              {
                action: "add",
                email,
                role,
                firstName: draft.firstName.trim(),
                lastName: draft.lastName.trim(),
              },
              accessToken,
            ),
      "Added to the team",
      "We couldn't add them. Try again.",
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
              {role === "owner" ? (
                <span>
                  An Owner must already have an account, and has full access, including this page.
                </span>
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
              <CustomSelect
                ariaLabel="Role"
                value={role}
                options={ROLE_OPTIONS}
                onChange={(next) => setRole(next as PlatformTeamRole)}
              />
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

function MemberPage({ member }: { member: PlatformTeamMember }) {
  const { back, currentUserId } = usePortal();
  const team = useTeamAction();
  const organizations = usePortalOrganizations();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [role, setRole] = useState<PlatformTeamRole>(member.role);
  const [nextOrg, setNextOrg] = useState("");
  const [nextOrgRole, setNextOrgRole] = useState<AssignableOrganizationRole>("user");
  const isOwner = member.role === "owner";
  const isYou = member.id === currentUserId;
  const name = teamMemberName(member);
  const close = () => setDialog(null);
  const asking = team.stepUpDialog ? null : dialog;

  async function confirm(...args: Parameters<typeof team.run>) {
    if (await team.run(...args)) close();
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        onBack={back}
        avatar={
          <PersonAvatar person={{ id: member.id, userId: member.id }} name={name} size={52} />
        }
        title={isYou ? "You" : name}
        subtitle={TEAM_ROLE_LABELS[member.role]}
      />
      {member.deactivatedAt ? (
        <Banner tone="warning">They cannot sign in until you reactivate them.</Banner>
      ) : null}
      <PortalCard title="Account">
        <FactRow
          label="Role"
          actions={
            isOwner ? null : (
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => {
                  setRole(member.role);
                  setDialog("role");
                }}
              >
                Change role
              </Button>
            )
          }
        >
          {TEAM_ROLE_LABELS[member.role]}
          <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
            {TEAM_ROLE_DUTIES[member.role]}
          </span>
        </FactRow>
        <FactRow label="Email">{member.email ?? "Not recorded"}</FactRow>
        <FactRow
          label="Password"
          actions={
            member.email ? (
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => setDialog("reset")}
              >
                Send password reset
              </Button>
            ) : null
          }
        >
          They set it themselves
        </FactRow>
        <FactRow
          label="Last signed in"
          actions={
            isYou ? null : (
              <Button
                className="dg-btn dg-btn-secondary dg-btn-sm"
                onClick={() => setDialog("sessions")}
              >
                End all sessions
              </Button>
            )
          }
        >
          {member.lastSignInAt ? formatMoment(member.lastSignInAt) : "Never"}
        </FactRow>
      </PortalCard>
      {isYou ? null : (
        <PortalFoot>
          <Button
            className={`dg-btn ${member.deactivatedAt ? "dg-btn-primary" : "dg-btn-secondary"}`}
            onClick={() => setDialog("active")}
          >
            {member.deactivatedAt ? "Reactivate" : "Deactivate"}
          </Button>
          <Button className="dg-btn dg-btn-danger" onClick={() => setDialog("remove")}>
            Remove from team
          </Button>
        </PortalFoot>
      )}

      {asking === "role" ? (
        <ConfirmDialog
          title={`Change the role of ${name}?`}
          message={
            <div className="flex flex-col gap-3">
              <span>They are signed out and see the new portal next time.</span>
              <CustomSelect
                ariaLabel="New role"
                value={role}
                options={ROLE_OPTIONS}
                onChange={(next) => setRole(next as PlatformTeamRole)}
              />
            </div>
          }
          confirmLabel="Change role"
          variant="warning"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() => {
            if (role === member.role) return close();
            return confirm(
              (accessToken) =>
                role === "owner"
                  ? promoteGridmasterAccount(member.email ?? "", accessToken)
                  : changePlatformTeam(
                      { action: "changeRole", userId: member.id, role },
                      accessToken,
                    ),
              "Role changed",
              "We couldn't change that role. Try again.",
            );
          }}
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
              "We couldn't send that password reset.",
            )
          }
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
              "We couldn't end their sessions. Try again.",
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
              "We couldn't remove them. Try again.",
            );
            if (removed) back();
          }}
        />
      ) : null}
      {team.stepUpDialog}
    </div>
  );
}

/** Everyone who works on DubGrid, and the one role each of them has. */
export default function PortalTeam({ memberId }: { memberId?: string }) {
  const { go, back, currentUserId } = usePortal();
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
        subtitle="Each person has one role. Only you can assign roles."
        actions={
          <Button className="dg-btn dg-btn-primary" onClick={() => setAdding(true)}>
            Add someone
          </Button>
        }
      />
      {teamQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(teamQuery.error, "We couldn't load the team. Try again.")}
        </Banner>
      ) : null}
      <PortalCard>
        {teamQuery.isLoading ? (
          <PortalLoadingRows />
        ) : (
          members.map((member) => (
            <PortalRow
              key={member.id}
              avatar={
                <PersonAvatar
                  person={{ id: member.id, userId: member.id }}
                  name={teamMemberName(member)}
                  size={36}
                />
              }
              title={member.id === currentUserId ? "You" : teamMemberName(member)}
              subtitle={TEAM_ROLE_DUTIES[member.role]}
              meta={
                member.deactivatedAt
                  ? `${TEAM_ROLE_LABELS[member.role]}, deactivated`
                  : TEAM_ROLE_LABELS[member.role]
              }
              onOpen={() => go({ page: "team", memberId: member.id })}
            />
          ))
        )}
      </PortalCard>
      {adding ? <AddMember onClose={() => setAdding(false)} /> : null}
    </div>
  );
}
