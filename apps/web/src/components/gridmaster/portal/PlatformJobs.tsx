"use client";

import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import Modal from "@/components/Modal";
import { Banner } from "@/components/ui/Banner";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchPlatformJobRuns, fetchPlatformJobs } from "@/features/gridmaster/client";
import {
  JOB_OUTCOMES,
  PLATFORM_JOBS,
  describeJobCounts,
  jobNeedsAttention,
  type PlatformJob,
  type PlatformJobRun,
} from "@/features/gridmaster/platform-jobs";
import { platformSwitch, type PlatformSwitch } from "@/features/gridmaster/platform-switches";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { queryKeys } from "@/lib/query-keys";
import { formatMoment } from "../person/person-format";
import { usePortal } from "./navigation";
import { CellText, PlainTable, TableSkeleton, type TableColumn } from "./PortalTable";

function useJobStatuses() {
  const { can } = usePortal();
  return useQuery({
    queryKey: queryKeys.gridmaster.platformJobs(),
    queryFn: fetchPlatformJobs,
    enabled: can("health.read"),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

/** The jobs whose last run failed or never started, for Home. */
export function useJobProblems() {
  const query = useJobStatuses();
  const data = query.data?.jobs.flatMap(({ key, latest }) => {
    const job = PLATFORM_JOBS.find((entry) => entry.key === key);
    return job && latest && jobNeedsAttention(latest)
      ? [{ label: job.label, problem: latest.problem ?? JOB_OUTCOMES[latest.outcome].label }]
      : [];
  });
  return { data, error: query.error, isLoading: query.isLoading };
}

function Outcome({ run }: { run: PlatformJobRun }) {
  const { label, tone } = JOB_OUTCOMES[run.outcome];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}

const describeRun = (run: PlatformJobRun): string =>
  run.problem ?? (run.outcome === "worked" ? describeJobCounts(run.counts) : "");

/** Every background job: how its last run went, and its switch. */
export function PlatformJobs({
  isOn,
  drawSwitch,
}: {
  isOn: (key: string) => boolean;
  drawSwitch: (entry: PlatformSwitch) => ReactNode;
}) {
  const statuses = useJobStatuses();
  const [opened, setOpened] = useState<PlatformJob | null>(null);
  const latest = new Map(statuses.data?.jobs.map((entry) => [entry.key, entry.latest]));
  const switchOf = (job: PlatformJob) =>
    job.switchKey ? platformSwitch(job.switchKey) : undefined;

  const columns: TableColumn<PlatformJob>[] = [
    {
      id: "name",
      label: "Name",
      cell: (job) => (
        <CellText title={job.label} detail={job.every === "hour" ? "Every hour" : "Every day"} />
      ),
    },
    {
      id: "off",
      label: "When it is off",
      cell: (job) => switchOf(job)?.whenOff ?? "It can't be turned off.",
      from: "lg",
    },
    {
      id: "last",
      label: "Last run",
      cell: (job) => {
        const run = latest.get(job.key);
        const text = run ? formatMoment(run.startedAt) : statuses.data ? "None recorded yet" : "";
        return <span className="whitespace-nowrap">{text}</span>;
      },
      from: "sm",
    },
    {
      id: "result",
      label: "Result",
      cell: (job) => {
        const run = latest.get(job.key);
        const off = job.switchKey !== null && !isOn(job.switchKey);
        if (off) return <StatusPill>Off</StatusPill>;
        return run ? <Outcome run={run} /> : null;
      },
    },
    {
      id: "switch",
      label: "",
      align: "right",
      cell: (job) => {
        const entry = switchOf(job);
        return entry ? drawSwitch(entry) : null;
      },
    },
  ];

  return (
    <>
      {statuses.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(statuses.error, "Couldn't load the jobs' runs. Try again.")}
        </Banner>
      ) : null}
      <PlainTable
        label="Jobs"
        columns={columns}
        rows={PLATFORM_JOBS}
        rowKey={(job) => job.key}
        onOpen={(job) => () => setOpened(job)}
      />
      {opened ? <JobRuns job={opened} onClose={() => setOpened(null)} /> : null}
    </>
  );
}

const RUN_COLUMNS: TableColumn<PlatformJobRun>[] = [
  { id: "started", label: "Started", cell: (run) => formatMoment(run.startedAt) },
  { id: "result", label: "Result", cell: (run) => <Outcome run={run} /> },
  { id: "details", label: "Details", cell: describeRun },
];

function JobRuns({ job, onClose }: { job: PlatformJob; onClose: () => void }) {
  const runs = useQuery({
    queryKey: queryKeys.gridmaster.platformJobRuns(job.key),
    queryFn: () => fetchPlatformJobRuns(job.key),
  });
  return (
    <Modal
      title={job.label}
      subtitle="The last 50 runs, kept for 90 days."
      onClose={onClose}
      style={{ maxWidth: 720 }}
    >
      {runs.isLoading ? (
        <TableSkeleton rows={5} />
      ) : runs.error ? (
        <Banner tone="danger">
          {formatClientErrorMessage(runs.error, "Couldn't load these runs. Try again.")}
        </Banner>
      ) : runs.data?.runs.length ? (
        <PlainTable
          label="Runs"
          columns={RUN_COLUMNS}
          rows={runs.data.runs}
          rowKey={(run) => String(run.id)}
        />
      ) : (
        <p className="m-0 rounded-[14px] border border-dashed border-[var(--dg-color-border)] px-4 py-8 text-center text-[var(--dg-color-text-muted)]">
          No runs recorded yet.
        </p>
      )}
    </Modal>
  );
}
