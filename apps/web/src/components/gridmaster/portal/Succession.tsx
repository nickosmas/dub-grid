"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import CustomSelect from "@/components/CustomSelect";
import { Banner } from "@/components/ui/Banner";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { changePlatformSuccession, fetchPlatformSuccession } from "@/features/gridmaster/client";
import type { PlatformSuccession, SuccessionAction } from "@/features/gridmaster/succession";
import { teamMemberName, type PlatformTeamMember } from "@/features/gridmaster/team";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { formatMoment } from "../person/person-format";
import { usePortal } from "./navigation";
import { PortalCard, PortalEmptyRow, PortalLoadingRows, PortalRow } from "./PortalCard";
import { useTeamAction } from "./useTeamAction";

const small = "dg-btn dg-btn-secondary dg-btn-sm";
const NOBODY = "";

function useSuccession() {
  return useQuery({
    queryKey: queryKeys.gridmaster.succession(),
    queryFn: () => fetchPlatformSuccession().then((result) => result.succession),
    staleTime: 30_000,
  });
}

const isDue = ({ availableAt }: PlatformSuccession) =>
  availableAt !== null && Date.parse(availableAt) <= Date.now();

function nameOf(succession: PlatformSuccession, members: PlatformTeamMember[]): string {
  const member = members.find((entry) => entry.id === succession.successorId);
  return member ? teamMemberName(member) : "Your successor";
}

function requestStatus(succession: PlatformSuccession, name: string): string {
  return isDue(succession)
    ? `${name} asked to become an Owner and can take over now, unless an Owner refuses.`
    : `${name} asked to become an Owner and can take over on ${formatMoment(succession.availableAt!)}, unless an Owner refuses.`;
}

/** A successor's request an Owner still has to answer. Null for everyone else. */
export function usePendingSuccession(): PlatformSuccession | null {
  const { can } = usePortal();
  const { data } = useSuccession();
  return can("team.owners") && data?.availableAt ? data : null;
}

/** On an Owner's Home while someone waits to become one. */
export function SuccessionBanner({ members }: { members: PlatformTeamMember[] }) {
  const { go } = usePortal();
  const succession = usePendingSuccession();
  if (!succession) return null;
  return (
    <Banner
      tone="warning"
      action={
        <Button className={small} onClick={() => go({ page: "team" })}>
          Review
        </Button>
      }
    >
      {requestStatus(succession, nameOf(succession, members))}
    </Banner>
  );
}

function OwnerSuccession({
  succession,
  members,
}: {
  succession: PlatformSuccession | null;
  members: PlatformTeamMember[];
}) {
  const team = useTeamAction();
  const [dialog, setDialog] = useState<"name" | "refuse" | null>(null);
  const [chosen, setChosen] = useState(NOBODY);
  const administrators = members.filter(
    (member) => member.access.includes("administrator") && !member.deactivatedAt,
  );
  const successor = members.find((member) => member.id === succession?.successorId);
  const name = succession ? nameOf(succession, members) : "";
  const close = () => setDialog(null);
  const asking = team.stepUpDialog ? null : dialog;

  async function send(input: SuccessionAction, success: string) {
    const sent = await team.run(
      (accessToken) => changePlatformSuccession(input, accessToken),
      success,
      "We couldn't save this. Try again.",
    );
    if (sent) close();
  }

  const choose = (
    <Button
      className={small}
      onClick={() => {
        setChosen(succession?.successorId ?? NOBODY);
        setDialog("name");
      }}
    >
      {succession ? "Change" : "Choose a successor"}
    </Button>
  );

  return (
    <>
      <PortalCard title="Successor" actions={administrators.length > 0 ? choose : null}>
        {succession ? (
          <PortalRow
            avatar={
              successor ? (
                <PersonAvatar
                  person={{ id: successor.id, userId: successor.id }}
                  name={name}
                  size={36}
                />
              ) : undefined
            }
            title={name}
            subtitle={
              succession.availableAt
                ? requestStatus(succession, "They")
                : "Can ask to become an Owner if no Owner can be reached. You have seven days to refuse."
            }
            actions={
              succession.availableAt ? (
                <Button className={small} onClick={() => setDialog("refuse")}>
                  Refuse
                </Button>
              ) : null
            }
          />
        ) : (
          <PortalEmptyRow>
            {administrators.length > 0
              ? "No successor. If no Owner can sign in, nobody can take over."
              : "Add an Administrator first. The successor must be one."}
          </PortalEmptyRow>
        )}
      </PortalCard>
      {asking === "name" ? (
        <ConfirmDialog
          title="Choose a successor"
          message={
            <div className="flex flex-col gap-3">
              <span>
                If no Owner can be reached, they can ask to become an Owner. Every Owner is told
                each day and can refuse. After seven days without a refusal, they can take over.
              </span>
              <CustomSelect
                ariaLabel="Successor"
                value={chosen}
                options={[
                  { value: NOBODY, label: "Nobody" },
                  ...administrators.map((member) => ({
                    value: member.id,
                    label: teamMemberName(member),
                  })),
                ]}
                onChange={setChosen}
              />
            </div>
          }
          confirmLabel="Save"
          variant="info"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() => {
            if (chosen === (succession?.successorId ?? NOBODY)) return close();
            return send(
              { action: "name", userId: chosen || null },
              chosen ? "Successor saved" : "Successor removed",
            );
          }}
        />
      ) : null}
      {asking === "refuse" ? (
        <ConfirmDialog
          title={`Refuse ${name}'s request?`}
          message="They do not become an Owner. They stay your successor and can ask again."
          confirmLabel="Refuse"
          variant="warning"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() => send({ action: "refuse" }, "Request refused")}
        />
      ) : null}
      {team.stepUpDialog}
    </>
  );
}

function OwnSuccession({ succession }: { succession: PlatformSuccession }) {
  const team = useTeamAction();
  const [asking, setAsking] = useState<"request" | "complete" | null>(null);
  const due = isDue(succession);
  const close = () => setAsking(null);

  async function send(action: "request" | "withdraw" | "complete", success: string) {
    const sent = await team.run(
      (accessToken) => changePlatformSuccession({ action }, accessToken),
      success,
      "We couldn't save this. Try again.",
    );
    if (!sent) return;
    close();
    // They are signed out: the next sign-in is as an Owner.
    if (action === "complete") window.location.reload();
  }

  return (
    <>
      <PortalCard title="Successor">
        <PortalRow
          title="You are the successor"
          subtitle={
            !succession.availableAt
              ? "If no Owner can be reached, you can ask to become an Owner."
              : due
                ? "No Owner refused your request. You can become an Owner now."
                : `You asked to become an Owner and can take over on ${formatMoment(succession.availableAt)}, unless an Owner refuses.`
          }
          actions={
            <>
              {succession.availableAt ? (
                <Button
                  className={small}
                  disabled={team.busy}
                  onClick={() => send("withdraw", "Request withdrawn")}
                >
                  Withdraw request
                </Button>
              ) : null}
              {!succession.availableAt || due ? (
                <Button className={small} onClick={() => setAsking(due ? "complete" : "request")}>
                  {due ? "Become an Owner" : "Ask to become an Owner"}
                </Button>
              ) : null}
            </>
          }
        />
      </PortalCard>
      {asking && !team.stepUpDialog ? (
        <ConfirmDialog
          title={asking === "complete" ? "Become an Owner?" : "Ask to become an Owner?"}
          message={
            asking === "complete"
              ? "You are signed out now, and you are an Owner when you sign in again. Current Owners keep their access."
              : "Every Owner is told now and each day, and can refuse. After seven days without a refusal, you can become an Owner."
          }
          confirmLabel={asking === "complete" ? "Become an Owner" : "Ask to become an Owner"}
          variant="warning"
          isLoading={team.busy}
          onCancel={close}
          onConfirm={() =>
            asking === "complete"
              ? send("complete", "You are an Owner. Sign in again.")
              : send("request", "Every Owner has been told")
          }
        />
      ) : null}
      {team.stepUpDialog}
    </>
  );
}

/** Who takes over when no Owner can: an Owner's choice, or the successor's own steps. */
export function SuccessionCard({ members }: { members: PlatformTeamMember[] }) {
  const { can } = usePortal();
  const query = useSuccession();
  const isOwner = can("team.owners");
  if (query.error) {
    return isOwner ? (
      <Banner tone="danger">
        {formatClientErrorMessage(query.error, "We couldn't load the successor. Try again.")}
      </Banner>
    ) : null;
  }
  if (query.isLoading) {
    return isOwner ? (
      <PortalCard title="Successor">
        <PortalLoadingRows rows={1} />
      </PortalCard>
    ) : null;
  }
  if (isOwner) return <OwnerSuccession succession={query.data ?? null} members={members} />;
  return query.data ? <OwnSuccession succession={query.data} /> : null;
}
