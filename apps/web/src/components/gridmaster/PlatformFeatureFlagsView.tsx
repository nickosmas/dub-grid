"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { fetchPlatformFeatureFlags, updatePlatformFeatureFlag } from "@/features/gridmaster/client";
import {
  PLATFORM_SWITCHES,
  startsOn,
  type PlatformSwitch,
} from "@/features/gridmaster/platform-switches";
import { Switch } from "@/components/ui/switch";
import { StatusPill } from "@/components/ui/status-pill";
import { Banner } from "@/components/ui/Banner";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { usePortal } from "./portal/navigation";
import { PlatformHealth } from "./portal/PlatformHealth";
import { PlatformJobs } from "./portal/PlatformJobs";
import { PortalHeading } from "./portal/PortalCard";
import { PortalSection } from "./portal/PortalFigures";
import { CellText, PlainTable, TableSkeleton, type TableColumn } from "./portal/PortalTable";

export default function PlatformFeatureFlagsView() {
  const { can } = usePortal();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<PlatformSwitch | null>(null);

  const stepUp = useStepUpAction();

  const flagsQuery = useQuery({
    queryKey: queryKeys.gridmaster.platformFlags(),
    queryFn: fetchPlatformFeatureFlags,
  });
  const flags = new Map((flagsQuery.data?.flags ?? []).map((flag) => [flag.key, flag]));
  const isOn = (key: string) => flags.get(key)?.enabled ?? startsOn(key);

  const mutation = useMutation({
    mutationFn: (input: Parameters<typeof updatePlatformFeatureFlag>[0]) =>
      stepUp.run((accessToken) => updatePlatformFeatureFlag(input, accessToken)),
    onSuccess: (completed) => {
      if (completed) toast.success("Feature updated");
    },
    onError: (err: unknown) => {
      toast.error(formatClientErrorMessage(err, "Couldn't change that feature. Try again."));
    },
    onSettled: () => {
      setPending(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.gridmaster.platformFlags() });
    },
  });

  const drawSwitch = (entry: PlatformSwitch) => (
    <Switch
      checked={isOn(entry.key)}
      disabled={
        mutation.isPending ||
        // Turning billing off for everyone is an Owner's decision.
        (entry.key === "stripe" && isOn(entry.key) && !can("billing.switch")) ||
        (entry.startsOff && !isOn(entry.key) && !can("people.delete"))
      }
      ariaLabel={`${entry.label}. When it is off: ${entry.whenOff}`}
      onChange={() => setPending(entry)}
    />
  );

  const columns: TableColumn<PlatformSwitch>[] = [
    {
      id: "name",
      label: "Name",
      cell: (entry) => <CellText title={entry.label} />,
    },
    { id: "off", label: "When it is off", cell: (entry) => entry.whenOff, from: "sm" },
    {
      id: "status",
      label: "Status",
      cell: (entry) => (
        <StatusPill tone={isOn(entry.key) ? "success" : "danger"}>
          {isOn(entry.key) ? "On" : "Off"}
        </StatusPill>
      ),
    },
    {
      id: "switch",
      label: "",
      cell: drawSwitch,
      align: "right",
    },
  ];
  const turningOff = pending !== null && isOn(pending.key);

  return (
    <div className="flex flex-col gap-6">
      <PortalHeading
        title="Features and jobs"
        subtitle="A switch here affects every organization at once. Each line says what happens when it is off."
      />
      {flagsQuery.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(flagsQuery.error, "Couldn't load features. Try again.")}
        </Banner>
      ) : null}
      <PlatformHealth />
      <PortalSection title="Features">
        {flagsQuery.isLoading ? (
          <TableSkeleton rows={5} />
        ) : flagsQuery.data ? (
          <PlainTable
            label="Features"
            columns={columns}
            rows={PLATFORM_SWITCHES.filter((entry) => entry.kind === "feature")}
            rowKey={(entry) => entry.key}
          />
        ) : null}
      </PortalSection>
      <PortalSection title="Jobs">
        {flagsQuery.isLoading ? (
          <TableSkeleton rows={5} />
        ) : flagsQuery.data ? (
          <PlatformJobs isOn={isOn} drawSwitch={drawSwitch} />
        ) : null}
      </PortalSection>

      {stepUp.dialog}
      {pending && !stepUp.dialog && (
        <ConfirmDialog
          title={turningOff ? `Turn off ${pending.label}?` : `Turn on ${pending.label}?`}
          message={
            turningOff ? (
              <TurningOff entry={pending} />
            ) : (
              (pending.whenOn ?? "It comes back for every organization right away.")
            )
          }
          confirmLabel={turningOff ? "Turn it off" : "Turn it on"}
          variant={turningOff !== Boolean(pending.startsOff) ? "danger" : "info"}
          isLoading={mutation.isPending}
          onConfirm={() =>
            mutation
              .mutateAsync({
                key: pending.key,
                enabled: !turningOff,
                expectedUpdatedAt: flags.get(pending.key)?.updatedAt ?? null,
              })
              .catch(() => undefined)
          }
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}

/** What turning it off does, and word for word what people will read. */
function TurningOff({ entry }: { entry: PlatformSwitch }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="m-0">
        {entry.whenOff}
        {entry.startsOff ? null : " This affects every organization right away."}
      </p>
      {entry.notice ? (
        <section className="flex flex-col gap-2" aria-label={entry.notice.audience}>
          <h3 className="m-0 text-[length:var(--dg-fs-body-sm)] font-semibold text-[var(--dg-color-text-primary)]">
            {entry.notice.audience}
          </h3>
          <p className="m-0 rounded-[14px] border border-[var(--dg-color-border)] bg-[var(--dg-color-bg)] px-4 py-3 text-[var(--dg-color-text-primary)]">
            {entry.notice.message}
          </p>
        </section>
      ) : null}
    </div>
  );
}
