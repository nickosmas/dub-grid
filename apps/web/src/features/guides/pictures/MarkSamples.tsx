"use client";

import { absenceStripeCss, resolveAbsenceStripes } from "@dubgrid/design-tokens";
import { useQuery } from "@tanstack/react-query";
import { History, Lock } from "lucide-react";
import { useTheme } from "next-themes";
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { AbsenceRunBar, AwayRunBar } from "@/components/schedule-grid/absenceRunBar";
import {
  AuthorBadge,
  GridDiffBadge,
  MentoredShiftBadge,
  RequestCornerFold,
  RequestWouldGetOutline,
  type GridDiffBadgeConfig,
} from "@/components/schedule-grid/badges";
import { fitGridText, gridFitLine } from "@/components/schedule-grid/gridFit";
import {
  getDraftBorder,
  getFocusAreaInitials,
  getPublishDiffRing,
  SINGLE_SHIFT_PILL_RADIUS,
} from "@/components/schedule-grid/gridHelpers";
import { NoteDots, type ScheduleNoteMark } from "@/components/schedule-grid/noteDots";
import { PublishStateBracket } from "@/components/schedule-grid/PublishStateBracket";
import {
  getOrganizationBootstrapQueryPolicy,
  type OrganizationBootstrap,
} from "@/features/organization/client/api";
import {
  DEFAULT_PREDEFINED_COLOR_BG,
  FILLED_PILL_BORDER,
  getReadableTextColor,
  resolveShiftPillColors,
} from "@/lib/colors";
import { queryKeys } from "@/lib/query-keys";
import type { MarkCard, MarkSetId } from "../marks-tour";
import "./mark-samples.css";

interface SampleShift {
  label: string;
  color: string;
  text: string;
}

/** What the organization itself schedules with, so a sample reads as its own grid does. */
interface Samples {
  hasNames: boolean;
  shift: SampleShift;
  absence: { name: string; color: string };
  area: string;
  noteTypes: OrganizationBootstrap["indicatorTypes"];
}

function samplesOf(data: OrganizationBootstrap | undefined): Samples {
  const isCurrent = ({ archivedAt }: { archivedAt?: string | null }) => !archivedAt;
  const hasNames = data?.org?.shiftDisplayMode === "name";
  const shift = data?.shiftCategories.find(isCurrent);
  const color = shift?.color ?? DEFAULT_PREDEFINED_COLOR_BG;
  const absences = data?.allAbsenceTypes.filter(isCurrent) ?? [];
  const dayOff = data?.org?.coverageRuleConfig?.dayOffAbsenceTypeId;
  const absence = absences.find(({ id }) => id !== dayOff) ?? absences[0];
  return {
    hasNames,
    shift: {
      label: (hasNames ? shift?.name : shift?.abbr?.trim() || shift?.name) ?? "Day",
      color,
      text: getReadableTextColor(color),
    },
    absence: { name: absence?.name ?? "Vacation", color: absence?.color ?? "#A5F3FC" },
    area: data?.focusAreas.filter(isCurrent).at(-1)?.name ?? "Night Shift",
    noteTypes: data?.indicatorTypes.filter(isCurrent) ?? [],
  };
}

const INSET = 4;

interface PillProps {
  samples: Samples;
  isDark: boolean;
  style?: CSSProperties;
  /** Drawn past the pill's edge, such as a change's word. */
  isOpen?: boolean;
  isOvernight?: boolean;
  children?: ReactNode;
}

function Pill({ samples, isDark, style, isOpen, isOvernight, children }: PillProps) {
  const { hasNames, shift } = samples;
  const colors = resolveShiftPillColors({ ...shift, border: "" }, isDark);
  return (
    <div
      className="dg-mark-pill"
      style={{
        inset: INSET,
        borderRadius: SINGLE_SHIFT_PILL_RADIUS,
        border: FILLED_PILL_BORDER,
        background: colors.color,
        color: colors.text,
        overflow: isOpen ? "visible" : "hidden",
        ...style,
      }}
    >
      <span
        data-pill-fit=""
        style={{
          ...gridFitLine(hasNames ? "var(--dg-fs-caption)" : "var(--dg-fs-title)", {
            wrap: hasNames,
          }),
          fontWeight: 600,
          lineHeight: 1.2,
        }}
      >
        {shift.label}
        {isOvernight ? <sup className="dg-mark-pill__next-day">+1</sup> : null}
      </span>
      {children}
    </div>
  );
}

function Sample({
  caption,
  span = 1,
  isPast,
  children,
}: {
  caption: string;
  span?: 1 | 2 | 3;
  isPast?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="dg-mark-sample" style={{ gridColumn: `span ${span}` }}>
      <div className="dg-mark-sample__cell" data-past={isPast || undefined}>
        {children}
      </div>
      <span className="dg-mark-sample__caption">{caption}</span>
    </div>
  );
}

type SetProps = Pick<PillProps, "samples" | "isDark">;

/** A bar drawn over three of a sample's days. */
const BAR = {
  runIndex: 0,
  length: 1,
  top: `${INSET}px`,
  left: `${INSET}px`,
  sideInset: INSET,
  bottom: INSET,
};

function Absences(props: SetProps) {
  const { samples, isDark } = props;
  const stripes = resolveAbsenceStripes(samples.absence.color, isDark);
  return (
    <>
      <Sample caption="Three days in a row" span={2}>
        <div className="dg-mark-sample__run">
          <AbsenceRunBar {...BAR} length={3} name={samples.absence.name} stripes={stripes} />
        </div>
      </Sample>
      <Sample caption="Left early">
        <Pill
          {...props}
          style={{ right: "50%", borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
        />
        <div
          className="dg-mark-pill"
          style={{
            inset: INSET,
            left: "50%",
            borderRadius: `0 ${SINGLE_SHIFT_PILL_RADIUS}px ${SINGLE_SHIFT_PILL_RADIUS}px 0`,
            border: FILLED_PILL_BORDER,
            background: absenceStripeCss(stripes.stripeA, stripes.stripeB),
          }}
        />
      </Sample>
    </>
  );
}

const Requests = (props: SetProps) => (
  <>
    <Sample caption="Waiting for a teammate">
      <Pill {...props}>
        <RequestCornerFold waitingOn="teammate" label="" />
      </Pill>
    </Sample>
    <Sample caption="Waiting for approval">
      <Pill {...props}>
        <RequestCornerFold waitingOn="manager" label="" />
      </Pill>
    </Sample>
    <Sample caption="Asked for this shift">
      <RequestWouldGetOutline label={props.samples.shift.label} waitingOn="manager" hint="" />
    </Sample>
  </>
);

function Notes({ canEdit, ...props }: SetProps & { canEdit: boolean }) {
  const { noteTypes, shift } = props.samples;
  const rim = resolveShiftPillColors({ ...shift, border: "" }, props.isDark).text;
  const marks = (count: number, state: ScheduleNoteMark["state"] = "published") =>
    Array.from({ length: count }, (_, index) => ({
      indicatorTypeId: noteTypes[index % noteTypes.length]?.id ?? 0,
      state,
    }));
  const noted = (caption: string, noteMarks: ScheduleNoteMark[]) => (
    <Sample caption={caption}>
      <Pill {...props}>
        <NoteDots
          marks={noteMarks}
          indicatorTypes={noteTypes}
          placement="overlay"
          rimColor={rim}
          isDark={props.isDark}
        />
      </Pill>
    </Sample>
  );
  return (
    <>
      {noted(noteTypes[0]?.name ?? "One note", marks(1))}
      {noted("Four notes", marks(4))}
      {canEdit ? noted("Not published yet", marks(1, "draft_added")) : noted("Two notes", marks(2))}
    </>
  );
}

function Extras({ hasAreas, ...props }: SetProps & { hasAreas: boolean }) {
  const { area, shift } = props.samples;
  const wing = resolveShiftPillColors({ ...shift, border: "" }, props.isDark);
  return (
    <>
      {hasAreas ? (
        <Sample caption={area}>
          <Pill
            {...props}
            style={{
              paddingLeft: 18,
              background: "var(--dg-color-surface)",
              color: "var(--dg-color-text-primary)",
              borderColor: "var(--dg-color-border-strong)",
            }}
          >
            <span
              className="dg-mark-pill__wing"
              style={{ background: wing.color, color: wing.text }}
            >
              {getFocusAreaInitials(area)}
            </span>
          </Pill>
        </Sample>
      ) : null}
      <Sample caption="Mentored">
        <Pill {...props}>
          <MentoredShiftBadge />
        </Pill>
      </Sample>
      <Sample caption="Ends the next day">
        <Pill {...props} isOvernight />
      </Sample>
    </>
  );
}

const change = (
  kind: GridDiffBadgeConfig["kind"],
  source: GridDiffBadgeConfig["source"],
  label?: string,
): GridDiffBadgeConfig => ({
  source,
  kind,
  label,
  text: "",
  topOffset: 0,
  leftOffset: 4,
  overlapPillEdge: true,
});

const Drafts = (props: SetProps) => (
  <>
    <Sample caption="Added">
      <Pill {...props} style={{ border: getDraftBorder("new", "") }} />
    </Sample>
    <Sample caption="Changed by Maria">
      <Pill {...props} isOpen style={{ border: getDraftBorder("modified", ""), paddingBottom: 14 }}>
        <GridDiffBadge badge={change("modified", "draft")} />
      </Pill>
      <AuthorBadge name="Maria" />
    </Sample>
    <Sample caption="Removed">
      <Pill
        {...props}
        isOpen
        style={{
          border: getDraftBorder("deleted", ""),
          background: "var(--dg-color-danger-bg)",
          color: "var(--dg-color-danger-dark)",
          textDecoration: "line-through",
        }}
      >
        <GridDiffBadge badge={change("deleted", "draft")} />
      </Pill>
    </Sample>
  </>
);

const Changes = (props: SetProps) => (
  <>
    <Sample caption="New shift">
      <Pill {...props} style={{ boxShadow: getPublishDiffRing("new", "") }} />
    </Sample>
    <Sample caption="Changed shift">
      <Pill {...props} isOpen style={{ boxShadow: getPublishDiffRing("modified", "") }}>
        <GridDiffBadge badge={change("modified", "publish")} />
      </Pill>
    </Sample>
    <Sample caption="From a request">
      <Pill {...props} isOpen>
        <GridDiffBadge badge={change("new", "publish", "Picked up")} />
      </Pill>
    </Sample>
  </>
);

const Publishing = () => (
  <div className="dg-mark-sample dg-mark-sample--brackets">
    <PublishStateBracket
      dateRange=""
      run={{
        state: "published",
        label: "Published",
        details: [],
        start: -1,
        length: 1,
        openStart: true,
        openEnd: false,
      }}
    />
    <PublishStateBracket
      dateRange=""
      run={{
        state: "unpublished",
        label: "Not published yet",
        details: [],
        start: 0,
        length: 1,
        openStart: false,
        openEnd: true,
      }}
    />
  </div>
);

const People = ({ canEdit }: { canEdit: boolean }) => (
  <>
    {["Away", "Starts Mon", ...(canEdit ? [] : ["Offboarded"])].map((label) => (
      <Sample key={label} caption={BAR_CAPTIONS[label] ?? "Has left"}>
        <AwayRunBar {...BAR} label={label} />
      </Sample>
    ))}
    {canEdit ? (
      <Sample caption="Suspended">
        <span className="dg-mark-sample__name">
          Maria <Lock size={13} strokeWidth={2.4} />
        </span>
      </Sample>
    ) : null}
  </>
);
const BAR_CAPTIONS: Record<string, string> = {
  Away: "Away for now",
  "Starts Mon": "Hasn’t started",
};

const Past = (props: SetProps) => (
  <>
    <Sample caption="Passed" isPast>
      <Pill {...props} />
    </Sample>
    <Sample caption="Corrected" isPast>
      <Pill {...props} style={{ right: 20 }} />
      <span className="dg-mark-sample__corrected">
        <History size={9} strokeWidth={2.5} />
      </span>
    </Sample>
    <Sample caption="Still ahead">
      <Pill {...props} />
    </Sample>
  </>
);

const Counts = () => (
  <>
    <Sample caption="Four of four">
      <span className="dg-mark-count" data-status="covered">
        4
      </span>
    </Sample>
    <Sample caption="Three of four">
      <span className="dg-mark-count" data-status="short">
        3
      </span>
    </Sample>
    <Sample caption="No minimum set">
      <span className="dg-mark-count">2</span>
    </Sample>
  </>
);

export function MarkSamples({ set, canEdit, hasAreas }: MarkCard) {
  const isDark = useTheme().resolvedTheme === "dark";
  const { data } = useQuery<OrganizationBootstrap>({
    queryKey: queryKeys.org.bootstrap(),
    ...getOrganizationBootstrapQueryPolicy(),
  });
  const props = { samples: samplesOf(data), isDark };
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (root.current) fitGridText(root.current);
  });

  const sets: Record<MarkSetId, ReactNode> = {
    absences: <Absences {...props} />,
    requests: <Requests {...props} />,
    notes: <Notes {...props} canEdit={canEdit} />,
    extras: <Extras {...props} hasAreas={hasAreas} />,
    drafts: <Drafts {...props} />,
    changes: <Changes {...props} />,
    publishing: <Publishing />,
    people: <People canEdit={canEdit} />,
    past: <Past {...props} />,
    counts: <Counts />,
  };
  return (
    <div ref={root} className="dg-mark-samples" data-set={set}>
      {sets[set]}
    </div>
  );
}
