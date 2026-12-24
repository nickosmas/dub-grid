"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import type { LessonId } from "../guides";
import "./guide-picture.css";
import "./jar.css";
import "./shapes.css";

type Color = "teal" | "yellow" | "violet" | "coral";
type Motion = "in" | "out" | "slide" | "arc" | "pop" | "fade" | "leave" | "nod" | "grow";

/** Moves once, `at` seconds after the window opens; `from` is how far off it starts, or ends for "out". */
function Move({
  as,
  at,
  from: [x, y] = [0, 0],
  children,
}: {
  as: Motion;
  at: number;
  from?: [number, number];
  children: ReactNode;
}) {
  const style = { "--x": `${x}px`, "--y": `${y}px`, animationDelay: `${at}s` } as CSSProperties;
  return (
    <g className={`dg-shape dg-shape--${as}`} style={style}>
      {children}
    </g>
  );
}

const WIDE = 92;
const TALL = 44;
const COLUMNS = [38, 142, 246, 350] as const;
const ROWS = [17, 73, 129] as const;

interface PlaceProps {
  x: number;
  y: number;
  width?: number;
  height?: number;
}

const Shift = ({ color, ...place }: PlaceProps & { color: Color | "empty" | "ground" }) => {
  const { x, y, width = WIDE, height = TALL } = place;
  return <rect {...{ x, y, width, height }} rx={11} fill={`var(--shape-${color})`} />;
};

/** A shift with a shade under it, so it reads as lifted. */
const Lifted = ({ color, x, y }: PlaceProps & { color: Color }) => (
  <>
    <rect x={x + 1} y={y + 5} width={WIDE} height={TALL} rx={11} fill="var(--shape-shade)" />
    <Shift color={color} x={x} y={y} />
  </>
);

const Outline = ({ x, y, width = WIDE, height = TALL }: PlaceProps) => (
  <rect
    x={x + 3}
    y={y + 3}
    width={width - 6}
    height={height - 6}
    rx={10}
    className="dg-shapes__outline"
  />
);

function Absence({ x, y, width = WIDE, height = TALL }: PlaceProps) {
  const id = useId();
  return (
    <>
      <pattern
        id={id}
        width={16}
        height={16}
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <rect width={16} height={16} fill="var(--shape-stripe-1)" />
        <rect width={8} height={16} fill="var(--shape-stripe-2)" />
      </pattern>
      <rect {...{ x, y, width, height }} rx={11} fill={`url(#${id})`} />
    </>
  );
}

const FACES = {
  KC: ["#a78bfa", "#7c5ce0"],
  VG: ["#b9a84a", "#857620"],
  LM: ["#e2674f", "#b93d29"],
  MS: ["#4cc3a5", "#25896f"],
} as const;

function Face({ who, x, y, r }: { who: keyof typeof FACES; x: number; y: number; r: number }) {
  const id = useId();
  const [top, bottom] = FACES[who];
  return (
    <>
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor={top} />
        <stop offset="1" stopColor={bottom} />
      </linearGradient>
      <circle cx={x} cy={y} r={r} fill={`url(#${id})`} />
      <text x={x} y={y + r * 0.27} fontSize={r * 0.76} className="dg-shapes__initials">
        {who}
      </text>
    </>
  );
}

const Tick = ({ x, y }: { x: number; y: number }) => (
  <>
    <circle cx={x} cy={y} r={17} fill="var(--shape-check)" />
    <path
      d={`M${x - 7} ${y + 0.5}l5 5 9.5-10.5`}
      fill="none"
      stroke="var(--shape-check-mark)"
      strokeWidth={3.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>
);

const SwapMark = ({ x, y }: { x: number; y: number }) => (
  <>
    <circle cx={x} cy={y} r={20} fill="var(--shape-violet)" />
    <path
      d={`M${x - 9} ${y - 5}h17m-5-5 5 5-5 5M${x + 9} ${y + 6}h-17m5-5-5 5 5 5`}
      fill="none"
      stroke="var(--dg-color-text-inverse)"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>
);

type Cell = `${0 | 1 | 2}-${0 | 1 | 2 | 3}`;

/** A few days of the schedule, all empty unless colored; a skipped one is left for the scene to draw. */
function Days({
  skip = [],
  colors = {},
}: {
  skip?: Cell[];
  colors?: Partial<Record<Cell, Color>>;
}) {
  return ROWS.flatMap((y, row) =>
    COLUMNS.map((x, column) => {
      const cell = `${row}-${column}` as Cell;
      if (skip.includes(cell)) return null;
      return <Shift key={cell} x={x} y={y} color={colors[cell] ?? "empty"} />;
    }),
  );
}

/** Two people, and the way between them that a shift travels over. */
const LEFT = { x: 112, y: 138 };
const RIGHT = { x: 368, y: 138 };
const HELD_Y = 50;
const ACROSS = RIGHT.x - LEFT.x;

function TwoPeople({ nodAt = [0.2, 1.3] }: { nodAt?: [number, number] }) {
  return (
    <>
      <path d="M112 84C168 6 312 6 368 84" className="dg-shapes__path" />
      <Move as="nod" at={nodAt[0]}>
        <Face who="KC" {...LEFT} r={38} />
      </Move>
      <Move as="nod" at={nodAt[1]}>
        <Face who="VG" {...RIGHT} r={38} />
      </Move>
    </>
  );
}

const heldBy = ({ x }: { x: number }) => ({ x: x - WIDE / 2, y: HELD_Y });

/** Shifts dropping into the gaps a schedule has. */
const GAPS: Array<{ cell: Cell; x: number; y: number; from: [number, number] }> = [
  { cell: "1-0", x: 38, y: 73, from: [-190, -30] },
  { cell: "0-1", x: 142, y: 17, from: [40, -110] },
  { cell: "2-2", x: 246, y: 129, from: [30, 120] },
  { cell: "1-2", x: 246, y: 73, from: [280, -20] },
];

const PERSON_ROWS = [
  { who: "MS", y: 40 },
  { who: "LM", y: 95 },
  { who: "KC", y: 150 },
] as const;
const PERSON_DAYS = [130, 212, 294, 376];

const SCENES: Record<LessonId, { ground: Color; scene: () => ReactNode }> = {
  // One shift lifts out of a day and another takes its place.
  "change-day": {
    ground: "teal",
    scene: () => (
      <>
        <Days skip={["1-1"]} />
        <Outline x={142} y={73} />
        <Move as="out" at={0.3} from={[-300, -60]}>
          <Lifted color="teal" x={142} y={73} />
        </Move>
        <Move as="in" at={0.75} from={[400, -50]}>
          <Lifted color="yellow" x={142} y={73} />
        </Move>
      </>
    ),
  },
  // Two shifts and an absence stack up in one day.
  "fill-day": {
    ground: "teal",
    scene: () => (
      <>
        {[-24, 412].map((x) => (
          <Shift key={x} x={x} y={14} height={162} color="empty" />
        ))}
        <Shift x={150} y={14} width={180} height={162} color="empty" />
        <Move as="in" at={0.3} from={[-370, -30]}>
          <Shift x={160} y={24} width={160} color="teal" />
        </Move>
        <Move as="in" at={0.65} from={[370, -20]}>
          <Shift x={160} y={73} width={160} color="yellow" />
        </Move>
        <Move as="in" at={1} from={[-40, 120]}>
          <Absence x={160} y={122} width={160} />
        </Move>
      </>
    ),
  },
  // A copy leaves its shift where it is; a dragged shift leaves its day empty.
  "copy-shift": {
    ground: "teal",
    scene: () => (
      <>
        <Days skip={["0-0", "0-2", "2-1", "2-3"]} />
        <Outline x={246} y={17} />
        <Outline x={142} y={129} />
        <Shift x={350} y={129} color="empty" />
        <Shift x={38} y={17} color="teal" />
        <Move as="slide" at={0.3} from={[-208, 0]}>
          <Lifted color="teal" x={246} y={17} />
        </Move>
        <Move as="slide" at={1} from={[-208, 0]}>
          <Lifted color="yellow" x={350} y={129} />
        </Move>
      </>
    ),
  },
  // Last week's shifts are copied into the empty week under it.
  "fill-week": {
    ground: "yellow",
    scene: () =>
      COLUMNS.map((x, index) => {
        const color = index % 2 === 0 ? "teal" : "yellow";
        return (
          <g key={x}>
            <Shift x={x} y={42} color={color} />
            <Outline x={x} y={104} />
            <Move as="slide" at={0.3 + index * 0.2} from={[0, -62]}>
              <Lifted color={color} x={x} y={104} />
            </Move>
          </g>
        );
      }),
  },
  // Outlined drafts turn solid one after another, and then people see them.
  "publish-changes": {
    ground: "yellow",
    scene: () => (
      <>
        {COLUMNS.map((x, index) => (
          <g key={x}>
            {[17, 73].map((y, row) => (
              <g key={y}>
                <Outline x={x} y={y} />
                <Move as="pop" at={0.3 + (index + row) * 0.13}>
                  <Shift x={x} y={y} color={(index + row) % 2 === 0 ? "teal" : "yellow"} />
                </Move>
              </g>
            ))}
            <Move as="pop" at={1.15 + index * 0.1}>
              <Face who={(["MS", "LM", "KC", "VG"] as const)[index]!} x={x + 46} y={152} r={21} />
            </Move>
          </g>
        ))}
      </>
    ),
  },
  // Days that have passed; one is corrected and what was published stays behind it.
  "correct-day": {
    ground: "teal",
    scene: () => (
      <>
        <rect width={240} height={190} fill="var(--shape-empty)" />
        <Days skip={["1-1"]} />
        <g opacity={0.5}>
          <Move as="slide" at={0.3} from={[18, 16]}>
            <Shift x={124} y={57} color="teal" />
          </Move>
        </g>
        <Move as="in" at={0.6} from={[400, -40]}>
          <Lifted color="yellow" x={142} y={73} />
        </Move>
        <Move as="pop" at={1.15}>
          <Tick x={232} y={75} />
        </Move>
      </>
    ),
  },
  // Shifts find the gaps in a schedule.
  "auto-build": {
    ground: "yellow",
    scene: () => (
      <>
        <Days
          skip={GAPS.map(({ cell }) => cell)}
          colors={{
            "0-0": "yellow",
            "0-2": "yellow",
            "0-3": "yellow",
            "1-1": "yellow",
            "1-3": "yellow",
            "2-0": "yellow",
            "2-1": "yellow",
            "2-3": "yellow",
          }}
        />
        {GAPS.map(({ cell, x, y }) => (
          <Outline key={cell} x={x} y={y} />
        ))}
        {GAPS.map(({ cell, x, y, from }, index) => (
          <Move key={cell} as="in" at={0.3 + index * 0.27} from={from}>
            <Lifted color="teal" x={x} y={y} />
          </Move>
        ))}
      </>
    ),
  },
  // Someone new joins the others, and gets days of their own.
  "add-person": {
    ground: "coral",
    scene: () =>
      PERSON_ROWS.map(({ who, y }) => {
        const isNew = who === "KC";
        const days = PERSON_DAYS.map((x) => (
          <Shift key={x} x={x} y={y - 19} width={72} height={38} color="empty" />
        ));
        return (
          <g key={who}>
            {isNew ? (
              <>
                <circle cx={82} cy={y} r={20} className="dg-shapes__outline" />
                <Move as="in" at={0.3} from={[-160, 40]}>
                  <Face who={who} x={82} y={y} r={22} />
                </Move>
                {days.map((day, index) => (
                  <Move key={day.key} as="pop" at={0.85 + index * 0.12}>
                    {day}
                  </Move>
                ))}
              </>
            ) : (
              <>
                <Face who={who} x={82} y={y} r={22} />
                {days}
              </>
            )}
          </g>
        );
      }),
  },
  // Someone goes away: their shifts leave and one bar covers the days.
  "change-status": {
    ground: "coral",
    scene: () =>
      PERSON_ROWS.map(({ who, y }) => (
        <g key={who}>
          <Move as="nod" at={who === "LM" ? 0.25 : 0}>
            <Face who={who} x={82} y={y} r={22} />
          </Move>
          {PERSON_DAYS.map((x, index) => (
            <g key={x}>
              <Shift x={x} y={y - 19} width={72} height={38} color="empty" />
              {who === "LM" ? (
                <Move as="leave" at={0.5 + index * 0.08}>
                  <Shift x={x} y={y - 19} width={72} height={38} color="yellow" />
                </Move>
              ) : null}
            </g>
          ))}
          {who === "LM" ? (
            <Move as="grow" at={0.9}>
              <Absence x={130} y={y - 19} width={318} height={38} />
            </Move>
          ) : null}
        </g>
      )),
  },
  // The shift goes from one person to the other.
  "answer-requests": {
    ground: "violet",
    scene: () => (
      <>
        <TwoPeople />
        <Move as="arc" at={0.45} from={[-ACROSS, 0]}>
          <Lifted color="coral" {...heldBy(RIGHT)} />
        </Move>
      </>
    ),
  },
  // They keep the shift; what goes out to the others is an offer of it.
  "offer-shift": {
    ground: "violet",
    scene: () => (
      <>
        <path d="M172 72H338" className="dg-shapes__path" />
        <Move as="slide" at={0.35} from={[-142, 0]}>
          <Shift color="ground" x={208} y={HELD_Y} />
          <Outline x={208} y={HELD_Y} />
        </Move>
        <Shift color="coral" {...heldBy(LEFT)} />
        <Face who="KC" {...LEFT} r={38} />
        {(["MS", "LM", "VG"] as const).map((who, index) => (
          <Move key={who} as="nod" at={0.9 + index * 0.15}>
            <Face who={who} x={376} y={38 + index * 57} r={24} />
          </Move>
        ))}
      </>
    ),
  },
  // Each gets the other's shift.
  "swap-shift": {
    ground: "violet",
    scene: () => (
      <>
        <TwoPeople nodAt={[1.2, 1.2]} />
        <Move as="arc" at={0.4} from={[-ACROSS, 0]}>
          <Lifted color="coral" {...heldBy(RIGHT)} />
        </Move>
        <Move as="slide" at={0.5} from={[ACROSS, 0]}>
          <Lifted color="teal" {...heldBy(LEFT)} />
        </Move>
      </>
    ),
  },
  // They are absent instead, and their shift opens up to the others.
  "call-off": {
    ground: "violet",
    scene: () => (
      <>
        <Face who="KC" {...LEFT} r={38} />
        <Outline x={262} y={HELD_Y} />
        <Move as="pop" at={0.95}>
          <Absence {...heldBy(LEFT)} />
        </Move>
        <Move as="slide" at={0.35} from={[66 - 262, 0]}>
          <Lifted color="coral" x={262} y={HELD_Y} />
        </Move>
        {(["MS", "VG"] as const).map((who, index) => (
          <Move key={who} as="nod" at={1.1 + index * 0.15}>
            <Face who={who} x={280 + index * 56} y={138} r={24} />
          </Move>
        ))}
      </>
    ),
  },
  // A teammate asks to swap, and they say yes. Nobody's shift moves yet.
  "answer-teammate": {
    ground: "violet",
    scene: () => (
      <>
        <TwoPeople nodAt={[1.05, 0.2]} />
        <Shift color="coral" {...heldBy(RIGHT)} />
        <Shift color="teal" {...heldBy(LEFT)} />
        <Move as="slide" at={0.35} from={[98, 21]}>
          <SwapMark x={240} y={27} />
        </Move>
        <Move as="pop" at={1.15}>
          <Tick x={LEFT.x + 32} y={LEFT.y - 26} />
        </Move>
      </>
    ),
  },
  // An open shift leaves its day for the person who asked for it.
  "pick-up-shift": {
    ground: "violet",
    scene: () => (
      <>
        {[17, 129].map((y) => (
          <g key={y}>
            <Shift x={38} y={y} color="empty" />
            <Shift x={142} y={y} color="empty" />
          </g>
        ))}
        <Shift x={38} y={73} color="empty" />
        <Outline x={142} y={73} />
        <Move as="nod" at={1.05}>
          <Face who="VG" {...RIGHT} r={38} />
        </Move>
        <Move as="slide" at={0.4} from={[142 - 322, 73 - HELD_Y]}>
          <Lifted color="coral" {...heldBy(RIGHT)} />
        </Move>
      </>
    ),
  },
};

const Drawing = ({ ground, children }: { ground: Color; children: ReactNode }) => (
  <div className={`dg-shapes dg-shapes--${ground}`}>
    <svg viewBox="0 0 480 190">{children}</svg>
  </div>
);

/** What a lesson was about, acted out once. */
export function Recap({ lesson }: { lesson: LessonId }) {
  const { ground, scene } = SCENES[lesson];
  return <Drawing ground={ground}>{scene()}</Drawing>;
}

const JAR = "M76 10v44L14 146a11 11 0 0 0 9 17h154a11 11 0 0 0 9-17L124 54V10";
/** The sizes `scripts/guide-pictures/jar.mjs` drops in, in its order. */
const BRICKS: Array<[Color, number, number]> = [
  ["teal", 48, 26],
  ["yellow", 48, 26],
  ["violet", 34, 22],
  ["coral", 46, 26],
  ["teal", 38, 24],
];

/** Shifts dropped in a jar and shaken about, which never leave it. */
export const Jar = () => (
  <Drawing ground="coral">
    <g transform="translate(136 8) scale(1.03)">
      <g className="dg-jar">
        <path d={`${JAR}z`} className="dg-shapes__glass" />
        {BRICKS.map(([color, width, height], index) => (
          <rect
            key={index}
            width={width}
            height={height}
            rx={5}
            fill={`var(--shape-${color})`}
            className={`dg-jar__brick dg-jar__brick-${index}`}
          />
        ))}
        <path d={`${JAR}M66 10h68`} className="dg-shapes__rim" />
      </g>
    </g>
  </Drawing>
);
