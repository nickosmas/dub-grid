"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import CustomSelect from "@/components/CustomSelect";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import ConfirmDialog from "@/components/ConfirmDialog";
import { SectionNotice } from "@/components/ui/SectionNotice";
import {
  fetchGridmasterPerson,
  forceLogoutGridmasterUser,
  reinstateGridmasterUser,
  resetGridmasterPersonTwoFactor,
  setGridmasterPersonInternal,
  changeGridmasterPersonEmail,
  sendGridmasterPasswordReset,
  terminateGridmasterUser,
  updateGridmasterPersonName,
  updateGridmasterUserActivation,
  type GridmasterPersonTarget,
} from "@/features/gridmaster/client";
import { requireCredentialAssurance } from "@/features/account/client";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { ViewAppButton } from "@/components/gridmaster/ViewAppButton";
import { formatClientErrorMessage, formatOrganizationRoleLabel } from "@/lib/client-facing";
import { personTabs, type PersonTab } from "@/features/gridmaster/portal-areas";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { UnderlineTabs, underlineTabPanelProps } from "@/components/ui/underline-tabs";
import { queryKeys } from "@/lib/query-keys";
import { PersonInvitationActions } from "./PersonInvitationActions";
import { PersonSecurityCard } from "./PersonSecurityCard";
import { PersonHistoryCard } from "./PersonHistoryCard";
import { PersonNotificationsCard } from "./PersonNotificationsCard";
import { PersonSessionsCard } from "./PersonSessionsCard";
import { usePersonSecurityActions } from "./usePersonSecurityActions";
import { PersonStaffActions } from "./PersonStaffActions";
import { EmailTable } from "../portal/EmailTable";
import { PortalNotes } from "../portal/PortalNotes";
import { PersonConsentCard } from "./PersonConsentCard";
import { LegalHoldCard } from "../portal/LegalHoldCard";
import { PersonDataRequests } from "./PersonDataRequests";
import { PersonSection } from "./PersonField";
import { InvitationHistory, StaffFacts } from "./PersonOrganizationFacts";
import { PersonOrganizations } from "./PersonOrganizations";
import { PersonScheduleSection } from "./PersonScheduleSection";
import { PersonStates } from "./PersonStates";
import {
  formatActor,
  formatDay,
  formatMoment,
  getPersonName,
  getPrimaryOrgId,
} from "./person-format";
import type { PlatformTeamRole } from "@dubgrid/authz";
import type { DeletedAccount } from "@/features/gridmaster/deleted-accounts";
import type { GridmasterPersonRecord } from "@/features/gridmaster/person-record";
import { TEAM_ROLE_LABELS } from "@/features/gridmaster/team";
import { usePortal } from "../portal/navigation";
import { useRemember } from "../portal/recent";
import {
  FactRow,
  PortalCard,
  PortalEmptyRow,
  PortalFoot,
  PortalHeading,
  PortalLoadingRows,
} from "../portal/PortalCard";

type AccountDialog =
  | "deactivate"
  | "terminate"
  | "reinstate"
  | "forceLogout"
  | "reset"
  | "editName"
  | "changeEmail"
  | "mfaReset"
  | "internal"
  | null;

/** The account as it was, and how it came to be deleted. */
function DeletedAccountFacts({
  record,
  deleted,
}: {
  record: GridmasterPersonRecord;
  deleted: DeletedAccount;
}) {
  return (
    <>
      <FactRow label="Email">{deleted.email ?? "Erased"}</FactRow>
      <FactRow label="Last signed in">
        {deleted.lastSignInAt ? formatMoment(deleted.lastSignInAt) : "Never"}
      </FactRow>
      {deleted.createdAt ? (
        <FactRow label="Account created">{formatDay(deleted.createdAt)}</FactRow>
      ) : null}
      {deleted.teamRoles.map((team) => (
        <FactRow key={`${team.role}-${team.from}`} label="DubGrid team">
          {TEAM_ROLE_LABELS[team.role as PlatformTeamRole] ?? team.role}
          <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
            From {formatDay(team.from)}
            {team.to ? ` to ${formatDay(team.to)}` : ""}
          </span>
        </FactRow>
      ))}
      {deleted.terminatedAt ? (
        <FactRow label="Terminated" tone="danger">
          {formatDay(deleted.terminatedAt)}
          <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
            {deleted.terminatedReason ? `${deleted.terminatedReason}. ` : ""}This email can&apos;t
            be invited.
          </span>
        </FactRow>
      ) : null}
      <FactRow label="Deleted" tone="warning">
        {formatDay(deleted.deletedAt)}
        {deleted.deletedBy
          ? ` by ${formatActor(record, deleted.deletedBy) ?? "someone not recorded"}`
          : ""}
        <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
          {deleted.reason}
        </span>
      </FactRow>
    </>
  );
}

function PastOrganizations({ deleted }: { deleted: DeletedAccount }) {
  return (
    <PortalCard title="Past organizations">
      {deleted.organizations.length === 0 ? (
        <PortalEmptyRow>They never joined an organization.</PortalEmptyRow>
      ) : null}
      {deleted.organizations.map((organization) => (
        <FactRow key={organization.orgId} label={organization.orgName}>
          {formatOrganizationRoleLabel(organization.orgRole)}
          <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
            {organization.joinedAt ? `Joined ${formatDay(organization.joinedAt)}` : "Joined"}
            {organization.leftAt ? `, left ${formatDay(organization.leftAt)}` : ""}
          </span>
        </FactRow>
      ))}
    </PortalCard>
  );
}

function personKey(target: GridmasterPersonTarget) {
  return target.kind === "user"
    ? queryKeys.gridmaster.person("user", target.userId)
    : queryKeys.gridmaster.person("staff", target.employeeId);
}

/** One person, in the sections and with the actions the viewer's role works with. */
export default function GridmasterPersonView({
  target,
  tab,
  orgId,
}: {
  target: GridmasterPersonTarget;
  tab?: PersonTab;
  /** The organization they were opened from, or picked on the page. */
  orgId?: string;
}) {
  const { access, can, back, go, switchTo, currentUserId } = usePortal();
  const queryClient = useQueryClient();
  const stepUp = useStepUpAction();
  const [dialog, setDialog] = useState<AccountDialog>(null);
  const [busy, setBusy] = useState(false);
  const [terminateReason, setTerminateReason] = useState("");
  const [nameDraft, setNameDraft] = useState({ firstName: "", lastName: "" });
  const [emailDraft, setEmailDraft] = useState("");
  const [resetReason, setResetReason] = useState("");
  const [internalReason, setInternalReason] = useState("");

  const personQuery = useQuery({
    queryKey: personKey(target),
    queryFn: () => fetchGridmasterPerson(target).then((result) => result.person),
    staleTime: 30_000,
  });
  const securityActions = usePersonSecurityActions(
    personQuery.data?.account?.userId ?? null,
    refresh,
  );

  function refresh() {
    // The whole person subtree: the record, history, notifications and schedule.
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.personAll() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.allUsers() });
  }

  useRemember(
    currentUserId,
    personQuery.data
      ? {
          key: target.kind === "user" ? target.userId : target.employeeId,
          title: getPersonName(personQuery.data),
          subtitle: personQuery.data.organizations[0]?.org.name ?? "Person",
          place: { page: "person", target },
        }
      : null,
  );

  if (personQuery.isLoading) {
    return (
      <div className="flex flex-col gap-[18px]">
        <PortalHeading title="Person" onBack={back} />
        <PortalCard>
          <PortalLoadingRows />
        </PortalCard>
      </div>
    );
  }

  const record = personQuery.data;
  if (!record) {
    return (
      <div className="flex flex-col gap-[18px]">
        <PortalHeading title="Person" onBack={back} />
        <SectionNotice
          tone="danger"
          messages={[formatClientErrorMessage(personQuery.error, "Couldn't load this person.")]}
        />
        <Button
          className="dg-btn dg-btn-secondary self-start"
          onClick={() => personQuery.refetch()}
        >
          Try again
        </Button>
      </div>
    );
  }

  const account = record.account;
  const profile = record.profile;
  const name = getPersonName(record);
  const primaryOrgId = getPrimaryOrgId(record);
  const primaryOrgName = record.organizations.find(({ org }) => org.id === primaryOrgId)?.org.name;
  const terminated = Boolean(profile?.terminatedAt);
  const deactivated = Boolean(profile?.deactivatedAt);
  const signInEmail = account?.email ?? "";

  async function runAssured(
    action: (userId: string, accessToken: string) => Promise<unknown>,
    success: string | (() => void),
    failure: string,
  ) {
    if (!account) return;
    setBusy(true);
    try {
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        await action(account.userId, accessToken);
      });
      if (!completed) return;
      if (typeof success === "string") toast.success(success);
      else success();
      setDialog(null);
      setTerminateReason("");
      setResetReason("");
      setInternalReason("");
      refresh();
    } catch (error: unknown) {
      toast.error(formatClientErrorMessage(error, failure));
    } finally {
      setBusy(false);
    }
  }

  function handleDeactivate() {
    if (!primaryOrgId) return;
    const orgId = primaryOrgId;
    return runAssured(
      (userId, accessToken) =>
        updateGridmasterUserActivation({ userId, orgId, deactivate: !deactivated }, accessToken),
      deactivated ? "Account reactivated" : "Account deactivated",
      "The action could not be completed. Try again.",
    );
  }

  function handleTerminate() {
    const reason = terminateReason.trim();
    if (!reason) {
      toast.error("Give a reason for the termination.");
      return;
    }
    let sessionsEnded = true;
    return runAssured(
      async (userId, accessToken) => {
        const result = await terminateGridmasterUser(userId, reason, accessToken);
        sessionsEnded = result.sessionsEnded !== false;
      },
      () => {
        if (sessionsEnded) toast.success("Account terminated");
        else
          toast.warning(
            "Account terminated, but some devices may still be signed in. Use End all sessions to finish.",
          );
      },
      "Couldn't terminate that account. Try again.",
    );
  }

  const deactivateConfirm = dialog === "deactivate";
  const terminateConfirm = dialog === "terminate";
  const reinstateConfirm = dialog === "reinstate";
  const forceLogoutConfirm = dialog === "forceLogout";
  const resetConfirm = dialog === "reset";
  const editNameConfirm = dialog === "editName";
  const changeEmailConfirm = dialog === "changeEmail";
  const mfaResetConfirm = dialog === "mfaReset";
  const internalConfirm = dialog === "internal";
  const markingInternal = !profile?.isInternal;
  const nextEmail = emailDraft.trim();
  const closeDialog = () => {
    setDialog(null);
    setTerminateReason("");
    setResetReason("");
    setInternalReason("");
  };

  const small = "dg-btn dg-btn-secondary dg-btn-sm";
  const mayRecover = can("people.recover") && !terminated;
  const mayManageAccess = can("people.access.manage");
  // The organization they were opened from comes first everywhere on the page.
  const organizations = [
    ...record.organizations.filter(({ org }) => org.id === orgId),
    ...record.organizations.filter(({ org }) => org.id !== orgId),
  ];
  const staff = organizations.flatMap((organization) =>
    organization.employees.map((employee) => ({ employee, organization })),
  );
  const invited = record.organizations.filter(
    (organization) => organization.invitations.length > 0,
  );
  const tabs = personTabs(access, {
    hasAccount: Boolean(account),
    hasStaffRecord: staff.length > 0,
  });
  const current = tabs.find((item) => item.value === tab)?.value ?? "overview";
  const signsInTo = organizations
    .filter(({ membership }) => membership && !membership.archivedAt)
    .map(({ org }) => org);
  const belongsTo = organizations.filter(
    ({ membership, employees }) => (membership && !membership.archivedAt) || employees.length > 0,
  );
  const places = (belongsTo.length > 0 ? belongsTo : organizations).map(({ membership, org }) =>
    membership
      ? `${formatOrganizationRoleLabel(membership.orgRole)} at ${org.name}`
      : `On staff at ${org.name}`,
  );
  // The Overview lists every one, so the heading names a few.
  const placesLine =
    places.length > 3
      ? `${places[0]} and in ${places.length - 1} more organizations`
      : places.join(", ") || "In no organization";
  const accountId = account?.userId ?? record.deleted?.userId;
  const subtitle = record.deleted ? "Deleted account" : placesLine;
  const staffOrganizations = organizations.filter(({ employees }) => employees.length > 0);
  const scheduleOrganization = staffOrganizations[0];
  const twoFactor = record.security?.twoFactor;

  const overview = (
    <>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <PortalCard title="Account">
          {account ? (
            <>
              <FactRow
                label="Name"
                actions={
                  can("people.record.manage") ? (
                    <Button
                      className={small}
                      disabled={busy}
                      onClick={() => {
                        setNameDraft({
                          firstName: profile?.firstName ?? "",
                          lastName: profile?.lastName ?? "",
                        });
                        setDialog("editName");
                      }}
                    >
                      Edit name
                    </Button>
                  ) : null
                }
              >
                {[profile?.firstName, profile?.lastName].filter(Boolean).join(" ") || "Not set"}
              </FactRow>
              <FactRow
                label="Email"
                actions={
                  mayManageAccess && !terminated ? (
                    <Button
                      className={small}
                      disabled={busy}
                      onClick={() => {
                        setEmailDraft(account.email);
                        setDialog("changeEmail");
                      }}
                    >
                      Change email
                    </Button>
                  ) : null
                }
              >
                {account.email}
                <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
                  {account.emailConfirmedAt
                    ? `Confirmed ${formatDay(account.emailConfirmedAt)}`
                    : "Not confirmed"}
                </span>
              </FactRow>
              <FactRow
                label="Password"
                actions={
                  mayRecover ? (
                    <Button className={small} disabled={busy} onClick={() => setDialog("reset")}>
                      Send password reset
                    </Button>
                  ) : null
                }
              >
                They set it themselves
              </FactRow>
              {twoFactor ? (
                <FactRow
                  label="Two-factor"
                  actions={
                    mayManageAccess ? (
                      <Button
                        className={small}
                        disabled={busy}
                        onClick={() => setDialog("mfaReset")}
                      >
                        Reset two-factor
                      </Button>
                    ) : null
                  }
                >
                  {twoFactor.enabled
                    ? "On"
                    : twoFactor.reenrollRequiredAt
                      ? "Reset. They set it up at their next sign-in."
                      : "Off"}
                </FactRow>
              ) : null}
              <FactRow
                label="Sign-in lock"
                tone={record.loginLock?.locked ? "warning" : "neutral"}
                actions={
                  record.loginLock?.locked && mayRecover ? securityActions.loginLockActions : null
                }
              >
                {record.loginLock === null
                  ? "Only tracked in production"
                  : record.loginLock.locked
                    ? "Locked after too many attempts"
                    : "Not locked"}
              </FactRow>
              <FactRow label="Last signed in">
                {account.lastSignInAt ? formatMoment(account.lastSignInAt) : "Never"}
              </FactRow>
              <FactRow label="Account created">{formatDay(account.createdAt)}</FactRow>
              {record.earlierAccounts.map(({ userId, deletedAt }) => (
                <FactRow
                  key={userId}
                  label="Earlier account"
                  actions={
                    <Button
                      className={small}
                      onClick={() => go({ page: "person", target: { kind: "user", userId } })}
                    >
                      Open
                    </Button>
                  }
                >
                  Deleted {formatDay(deletedAt)}
                </FactRow>
              ))}
              {profile?.deactivatedAt ? (
                <FactRow label="Deactivated" tone="warning">
                  {formatDay(profile.deactivatedAt)} by{" "}
                  {formatActor(record, profile.deactivatedBy) ?? "someone not recorded"}
                </FactRow>
              ) : null}
              {profile?.deactivationWarnedAt ? (
                <FactRow label="Inactivity warning">
                  Sent {formatDay(profile.deactivationWarnedAt)}
                </FactRow>
              ) : null}
              {profile?.scheduledDeletionAt ? (
                <FactRow label="Deletion" tone="warning">
                  Set for {formatDay(profile.scheduledDeletionAt)}
                </FactRow>
              ) : null}
              {profile?.terminatedAt ? (
                <FactRow label="Terminated" tone="danger">
                  {formatDay(profile.terminatedAt)} by{" "}
                  {formatActor(record, profile.terminatedBy) ?? "someone not recorded"}
                  {profile.terminatedReason ? (
                    <span className="block text-[13px] text-[var(--dg-color-text-muted)]">
                      {profile.terminatedReason}
                    </span>
                  ) : null}
                </FactRow>
              ) : null}
            </>
          ) : record.deleted ? (
            <DeletedAccountFacts record={record} deleted={record.deleted} />
          ) : (
            <FactRow label="Account">
              None. They have a staff record but never got an account.
            </FactRow>
          )}
        </PortalCard>

        <div className="flex min-w-0 flex-col gap-[18px]">
          {record.deleted ? (
            <PastOrganizations deleted={record.deleted} />
          ) : (
            <PersonOrganizations
              record={record}
              userId={account?.userId ?? null}
              email={account && !terminated ? account.email : null}
              name={name}
              onChanged={refresh}
            />
          )}

          {invited.map((organization) => (
            <PersonSection
              key={organization.org.id}
              title={`Invitations from ${organization.org.name}`}
            >
              <InvitationHistory
                invitations={organization.invitations}
                record={record}
                renderActions={(invitation) => (
                  <PersonInvitationActions invitation={invitation} onChanged={refresh} />
                )}
              />
            </PersonSection>
          ))}

          {account && can("compliance.read") ? <PersonConsentCard record={record} /> : null}
          {accountId ? <PortalNotes about={{ userId: accountId }} /> : null}
          {accountId && can("people.data.manage") ? (
            <PersonDataRequests
              userId={accountId}
              name={name}
              erased={Boolean(record.deleted?.erasedAt)}
              onChanged={refresh}
            />
          ) : null}
          {accountId && accountId !== currentUserId && can("people.data.manage") ? (
            <LegalHoldCard about={{ userId: accountId }} name={name} />
          ) : null}
        </div>
      </div>

      {account && (can("people.hide") || mayManageAccess || can("people.terminate")) ? (
        <PortalFoot>
          {can("people.hide") ? (
            <Hint
              content={hint(
                profile?.isInternal
                  ? "Their organizations see their record again, and they count as a billed seat"
                  : "Hides their record from their organizations and stops billing them as a seat",
              )}
            >
              <Button
                className="dg-btn dg-btn-secondary"
                onClick={() => setDialog("internal")}
                disabled={busy}
              >
                {profile?.isInternal ? "Show to clients" : "Hide from clients"}
              </Button>
            </Hint>
          ) : null}
          {mayManageAccess && primaryOrgId && !terminated ? (
            <Button
              className={`dg-btn ${deactivated || can("people.terminate") ? "dg-btn-secondary" : "dg-btn-danger"}`}
              onClick={() => setDialog("deactivate")}
              disabled={busy}
            >
              {deactivated ? "Reactivate" : "Deactivate"}
            </Button>
          ) : null}
          {can("people.terminate") ? (
            terminated ? (
              <Button
                className="dg-btn dg-btn-secondary"
                onClick={() => setDialog("reinstate")}
                disabled={busy}
              >
                Reinstate
              </Button>
            ) : (
              <Button
                className="dg-btn dg-btn-danger"
                onClick={() => setDialog("terminate")}
                disabled={busy}
              >
                Terminate
              </Button>
            )
          ) : null}
        </PortalFoot>
      ) : null}
    </>
  );

  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading
        onBack={back}
        avatar={
          <PersonAvatar
            person={{
              id: accountId ?? staff[0]?.employee.id ?? name,
              userId: accountId,
              avatarColor: staff[0]?.employee.avatarColor,
            }}
            name={name}
            size={52}
          />
        }
        title={name}
        subtitle={subtitle}
        actions={
          account && !terminated && can("impersonation.view") ? (
            <>
              {primaryOrgId && !deactivated ? (
                <ViewAppButton
                  orgId={signsInTo[0]?.id ?? primaryOrgId}
                  organizationName={signsInTo[0]?.name ?? primaryOrgName ?? "the organization"}
                  organizations={signsInTo}
                  person={{ userId: account.userId, name }}
                  primary={!can("impersonation.change")}
                />
              ) : null}
              {can("impersonation.change") ? (
                <Button
                  className="dg-btn dg-btn-primary"
                  onClick={() =>
                    go({
                      page: "impersonate",
                      userId: account.userId,
                      orgIds: signsInTo.map(({ id }) => id),
                    })
                  }
                >
                  Impersonate
                </Button>
              ) : null}
            </>
          ) : null
        }
      />
      <PersonStates record={record} />
      {tabs.length > 1 ? (
        <UnderlineTabs<PersonTab>
          aria-label="Person sections"
          idPrefix="portal-person"
          items={tabs}
          value={current}
          onChange={(next) => switchTo({ page: "person", target, tab: next, orgId })}
        />
      ) : null}
      <div
        {...(tabs.length > 1 ? underlineTabPanelProps("portal-person", current) : {})}
        className="flex flex-col gap-[18px]"
      >
        {current === "overview" ? overview : null}
        {current === "staff"
          ? staff.map(({ employee, organization }) => (
              <PersonSection
                key={employee.id}
                title={`Staff record at ${organization.org.name}`}
                prominent
                actions={
                  can("people.record.manage") ? (
                    <PersonStaffActions
                      employee={employee}
                      organization={organization}
                      canInvite={can("organizations.manage")}
                      otherOrganizationNames={belongsTo
                        .filter(({ org }) => org.id !== organization.org.id)
                        .map(({ org }) => org.name)}
                      onChanged={refresh}
                    />
                  ) : null
                }
              >
                <StaffFacts employee={employee} organization={organization} record={record} />
              </PersonSection>
            ))
          : null}
        {current === "schedule" ? (
          can("impersonation.change") ? (
            scheduleOrganization?.employees.map((employee) => (
              <PersonSection
                key={employee.id}
                title={`Schedule at ${scheduleOrganization.org.name}`}
                prominent
                actions={
                  staffOrganizations.length > 1 ? (
                    <CustomSelect
                      ariaLabel="Organization"
                      value={scheduleOrganization.org.id}
                      options={[...staffOrganizations]
                        .sort((a, b) => a.org.name.localeCompare(b.org.name))
                        .map(({ org }) => ({ value: org.id, label: org.name }))}
                      onChange={(next) =>
                        switchTo({ page: "person", target, tab: "schedule", orgId: next })
                      }
                    />
                  ) : null
                }
              >
                <PersonScheduleSection employeeId={employee.id} />
              </PersonSection>
            ))
          ) : (
            <PortalCard>
              <PortalEmptyRow>Select View app to see the schedule.</PortalEmptyRow>
            </PortalCard>
          )
        ) : null}
        {current === "notifications" ? (
          <>
            <PersonNotificationsCard record={record} />
            {account && can("invitations.manage") ? (
              <PersonSection title="Emails">
                <EmailTable query={{ userId: account.userId }} only="person" />
              </PersonSection>
            ) : null}
          </>
        ) : null}
        {current === "devices" ? (
          <>
            <PersonSessionsCard
              record={record}
              actions={
                <Button className={small} disabled={busy} onClick={() => setDialog("forceLogout")}>
                  End all sessions
                </Button>
              }
              renderSessionActions={securityActions.renderSessionActions}
              renderPushActions={securityActions.renderPushActions}
              renderFeedActions={securityActions.renderFeedActions}
            />
            <PersonSecurityCard
              record={record}
              renderDeviceActions={securityActions.renderDeviceActions}
            />
          </>
        ) : null}
        {current === "history" ? <PersonHistoryCard target={target} record={record} /> : null}
      </div>
      {securityActions.dialog}

      {deactivateConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={deactivated ? "Reactivate this account?" : "Deactivate this account?"}
          message={
            deactivated
              ? "They regain platform access."
              : "They're blocked from signing in to every organization."
          }
          confirmLabel={deactivated ? "Reactivate" : "Deactivate"}
          variant={deactivated ? "info" : "danger"}
          isLoading={busy}
          onConfirm={handleDeactivate}
          onCancel={closeDialog}
        />
      )}

      {/* The reason is recorded on the account and in the audit log. */}
      {terminateConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Terminate this account?"
          message={
            <div className="flex flex-col gap-3">
              <textarea
                className="dg-input dg-input-multiline mt-0! resize-y"
                aria-label="Termination reason"
                placeholder="Reason (required, recorded in the audit log)"
                value={terminateReason}
                onChange={(event) => setTerminateReason(event.target.value)}
                rows={3}
              />
            </div>
          }
          summary={{
            points: [
              "Every organization membership ends now.",
              "All sessions are signed out now.",
              "No organization admin can invite, reactivate, or re-add this person.",
              "Only a Gridmaster can reinstate the account.",
            ],
          }}
          confirmLabel="Terminate account"
          variant="danger"
          isLoading={busy}
          onConfirm={handleTerminate}
          onCancel={closeDialog}
          hasUnsavedChanges={terminateReason.trim().length > 0}
        />
      )}

      {reinstateConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Reinstate this account?"
          message="This lifts the platform block only, and their memberships stay archived until you grant organization access again."
          confirmLabel="Reinstate"
          variant="info"
          isLoading={busy}
          onConfirm={() =>
            runAssured(
              (userId, accessToken) => reinstateGridmasterUser(userId, accessToken),
              "Account reinstated. Grant organization access again to restore their access.",
              "Couldn't reinstate that account. Try again.",
            )
          }
          onCancel={closeDialog}
        />
      )}

      {forceLogoutConfirm && !stepUp.dialog && (
        <ConfirmDialog
          icon={LogOut}
          title="End every session for this person?"
          message="They need to sign in again."
          confirmLabel="End all sessions"
          variant="danger"
          isLoading={busy}
          onConfirm={() =>
            runAssured(
              (userId, accessToken) => forceLogoutGridmasterUser(userId, accessToken),
              "Sessions ended",
              "Couldn't end their sessions. Try again.",
            )
          }
          onCancel={closeDialog}
        />
      )}

      {resetConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={`Send a password reset email to ${signInEmail}?`}
          confirmLabel="Send reset email"
          variant="info"
          isLoading={busy}
          onConfirm={() =>
            runAssured(
              (_userId, accessToken) => sendGridmasterPasswordReset(signInEmail, accessToken),
              `Password reset email sent to ${signInEmail}`,
              "Couldn't send that password reset.",
            )
          }
          onCancel={closeDialog}
        />
      )}
      {editNameConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Edit the name on this account?"
          message={
            <div className="flex flex-col gap-3">
              <span>Their staff records keep their own names.</span>
              <input
                className="dg-input"
                aria-label="First name"
                placeholder="First name"
                value={nameDraft.firstName}
                maxLength={100}
                onChange={(event) =>
                  setNameDraft((draft) => ({ ...draft, firstName: event.target.value }))
                }
              />
              <input
                className="dg-input"
                aria-label="Last name"
                placeholder="Last name"
                value={nameDraft.lastName}
                maxLength={100}
                onChange={(event) =>
                  setNameDraft((draft) => ({ ...draft, lastName: event.target.value }))
                }
              />
            </div>
          }
          confirmLabel="Save name"
          variant="info"
          isLoading={busy}
          onConfirm={() =>
            runAssured(
              (userId, accessToken) =>
                updateGridmasterPersonName(
                  userId,
                  { firstName: nameDraft.firstName.trim(), lastName: nameDraft.lastName.trim() },
                  accessToken,
                ),
              "Name saved",
              "Couldn't save that name. Try again.",
            )
          }
          onCancel={closeDialog}
          hasUnsavedChanges={
            nameDraft.firstName !== (profile?.firstName ?? "") ||
            nameDraft.lastName !== (profile?.lastName ?? "")
          }
        />
      )}

      {changeEmailConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Change this account's sign-in email?"
          message={
            <div className="flex flex-col gap-3">
              <span>They sign in with the new address from now on.</span>
              <input
                className="dg-input"
                type="email"
                aria-label="New sign-in email"
                value={emailDraft}
                maxLength={320}
                onChange={(event) => setEmailDraft(event.target.value)}
              />
            </div>
          }
          summary={{
            points: [
              "Every session ends.",
              "Both addresses are told about the change.",
              "Staff records take the new address too.",
            ],
          }}
          confirmLabel="Change email"
          variant="warning"
          isLoading={busy}
          onConfirm={() => {
            if (!nextEmail || nextEmail.toLowerCase() === signInEmail.toLowerCase()) {
              toast.error("Enter a different email address.");
              return;
            }
            return runAssured(
              (userId, accessToken) => changeGridmasterPersonEmail(userId, nextEmail, accessToken),
              `Sign-in email changed to ${nextEmail}`,
              "Couldn't change that email. Try again.",
            );
          }}
          onCancel={closeDialog}
          hasUnsavedChanges={emailDraft.trim() !== (account?.email ?? "")}
        />
      )}
      {mfaResetConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title="Reset this account's two-factor?"
          message={
            <div className="flex flex-col gap-3">
              <span>
                The authenticator app is removed. Use this only after confirming who they are.
              </span>
              <textarea
                className="dg-input dg-input-multiline mt-0! resize-y"
                aria-label="Reset reason"
                placeholder="Reason (required, recorded in the audit log)"
                value={resetReason}
                onChange={(event) => setResetReason(event.target.value)}
                rows={3}
              />
            </div>
          }
          summary={{
            points: [
              "Every session is signed out.",
              "An email tells them about the reset now.",
              "Two-factor is set up again at their next sign-in.",
            ],
          }}
          confirmLabel="Reset two-factor"
          variant="danger"
          isLoading={busy}
          onConfirm={() => {
            const reason = resetReason.trim();
            if (!reason) {
              toast.error("Give a reason for the reset.");
              return;
            }
            return runAssured(
              (userId, accessToken) => resetGridmasterPersonTwoFactor(userId, reason, accessToken),
              "Two-factor reset. They set it up again at their next sign-in.",
              "Couldn't reset their two-factor. Try again.",
            );
          }}
          onCancel={closeDialog}
          hasUnsavedChanges={resetReason.trim().length > 0}
        />
      )}
      {internalConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={
            markingInternal ? "Mark this account as internal?" : "Make this a client account again?"
          }
          message={
            <div className="flex flex-col gap-3">
              <textarea
                className="dg-input dg-input-multiline mt-0! resize-y"
                aria-label="Reason for the change"
                placeholder="Reason (required, recorded in the audit log)"
                value={internalReason}
                onChange={(event) => setInternalReason(event.target.value)}
                rows={3}
              />
            </div>
          }
          summary={{
            points: markingInternal
              ? [
                  "Their staff record, shifts, requests and access are hidden from their organizations.",
                  "Other internal accounts and Gridmasters still see them.",
                  "This person stops counting as a billed seat.",
                ]
              : [
                  "Their staff record, shifts and requests show to their organizations again.",
                  "This person counts as a billed seat.",
                ],
          }}
          confirmLabel={markingInternal ? "Hide from clients" : "Show to clients"}
          variant="warning"
          isLoading={busy}
          onConfirm={() => {
            const reason = internalReason.trim();
            if (!reason) {
              toast.error("Give a reason for the change.");
              return;
            }
            return runAssured(
              (userId, accessToken) =>
                setGridmasterPersonInternal(
                  userId,
                  { isInternal: markingInternal, reason },
                  accessToken,
                ),
              markingInternal ? "Hidden from clients" : "Shown to clients again",
              "Couldn't change that account. Try again.",
            );
          }}
          onCancel={closeDialog}
        />
      )}
      {stepUp.dialog}
    </div>
  );
}
