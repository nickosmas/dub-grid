/**
 * Works out how shifts tumble in the test sandbox's jar, and writes it as CSS.
 * The bricks are solid: none passes through the glass or another brick, which
 * the end of this script checks. Run it with `npm run guides:jar`.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Each brick's size, in the jar's own 200 by 170 drawing, in the order they drop in. */
const BRICKS = [
  [48, 26],
  [48, 26],
  [34, 22],
  [46, 26],
  [38, 24],
];
const SECONDS = 3.8;
const STEP = 1 / 480;
const FRAMES_PER_SECOND = 30;
/** Kept between a brick and the middle of the glass line. */
const CLEARANCE = 3.6;
const GRAVITY = 2000;
const SHAKE = { from: 1.4, to: 2.4, degrees: 9, sideways: 11, perSecond: 3.6 };
/** The jar rocks on the middle of its base. */
const [PIVOT_X, FLOOR] = [100, 163];
const [NECK_LEFT, NECK_RIGHT, SHOULDER] = [76, 124, 54];
/** The left side of the glass; the right mirrors it. */
const WALLS = [
  [14, 146, 76, 54],
  [23, 163, 14, 146],
].map(([ax, ay, bx, by]) => {
  const length = Math.hypot(bx - ax, by - ay);
  const [nx, ny] = [-(by - ay) / length, (bx - ax) / length];
  const facesIn = (100 - ax) * nx + (120 - ay) * ny > 0 ? 1 : -1;
  return [ax, ay, nx * facesIn, ny * facesIn];
});

function rockAt(time) {
  if (time <= SHAKE.from || time >= SHAKE.to) return [0, 0];
  const strength = Math.sin((Math.PI * (time - SHAKE.from)) / (SHAKE.to - SHAKE.from)) ** 0.7;
  const turn = 2 * Math.PI * SHAKE.perSecond * (time - SHAKE.from);
  return [
    (SHAKE.degrees * Math.PI * strength * Math.sin(turn)) / 180,
    SHAKE.sideways * strength * Math.sin(turn + 0.9),
  ];
}

/** A point on the page, as the jar's own drawing has it. */
function inJar([x, y], [angle, shift]) {
  const [cos, sin] = [Math.cos(-angle), Math.sin(-angle)];
  const [dx, dy] = [x - PIVOT_X - shift, y - FLOOR];
  return [PIVOT_X + dx * cos - dy * sin, FLOOR + dx * sin + dy * cos];
}

/** How far past the glass a point is, and the way back in; null when it is inside. */
function pastGlass([x, y], clearance) {
  const found = [];
  if (y > FLOOR - clearance) found.push([y - FLOOR + clearance, 0, -1]);
  if (y < SHOULDER) {
    if (x < NECK_LEFT + clearance) found.push([NECK_LEFT + clearance - x, 1, 0]);
    if (x > NECK_RIGHT - clearance) found.push([x - NECK_RIGHT + clearance, -1, 0]);
  } else {
    for (const [ax, ay, nx, ny] of WALLS) {
      for (const side of [1, -1]) {
        const within = ((side > 0 ? x : 200 - x) - ax) * nx + (y - ay) * ny;
        if (within < clearance) found.push([clearance - within, nx * side, ny]);
      }
    }
  }
  return found.sort((a, b) => b[0] - a[0])[0] ?? null;
}

const between = ([ax, ay], [bx, by], at) => [ax + (bx - ax) * at, ay + (by - ay) * at];

function keepShape({ corners, width, height }) {
  const across = Math.hypot(width, height);
  for (const [a, b, length] of [
    [0, 1, width],
    [1, 2, height],
    [2, 3, width],
    [3, 0, height],
    [0, 2, across],
    [1, 3, across],
  ]) {
    const [p, q] = [corners[a], corners[b]];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const now = Math.hypot(dx, dy);
    const fix = (now - length) / now / 2;
    p[0] += dx * fix;
    p[1] += dy * fix;
    q[0] -= dx * fix;
    q[1] -= dy * fix;
  }
}

function keepInside({ corners, before }, rock) {
  const [cos, sin] = [Math.cos(rock[0]), Math.sin(rock[0])];
  for (let a = 0; a < 4; a += 1) {
    const b = (a + 1) % 4;
    for (let k = 0; k < 6; k += 1) {
      const at = k / 6;
      const past = pastGlass(inJar(between(corners[a], corners[b], at), rock), CLEARANCE);
      if (!past) continue;
      const [depth, nx, ny] = past;
      const [wx, wy] = [nx * cos - ny * sin, nx * sin + ny * cos];
      const push = depth / ((1 - at) ** 2 + at * at);
      for (const [corner, share] of [
        [a, 1 - at],
        [b, at],
      ]) {
        const [now, last] = [corners[corner], before[corner]];
        now[0] += wx * push * share;
        now[1] += wy * push * share;
        const slide = -(now[0] - last[0]) * wy + (now[1] - last[1]) * wx;
        last[0] -= wy * slide * 0.03 * share;
        last[1] += wx * slide * 0.03 * share;
      }
    }
  }
}

function keepApart(one, other) {
  let closest = null;
  for (const [held, pushed] of [
    [one, other],
    [other, one],
  ]) {
    const { corners } = held;
    const middle = corners.reduce((sum, [x, y]) => [sum[0] + x / 4, sum[1] + y / 4], [0, 0]);
    for (let a = 0; a < 4; a += 1) {
      const b = (a + 1) % 4;
      const [ex, ey] = [corners[b][0] - corners[a][0], corners[b][1] - corners[a][1]];
      const length = Math.hypot(ex, ey);
      let [nx, ny] = [ey / length, -ex / length];
      if ((middle[0] - corners[a][0]) * nx + (middle[1] - corners[a][1]) * ny > 0)
        [nx, ny] = [-nx, -ny];
      const reach = pushed.corners.map(
        ([x, y]) => (x - corners[a][0]) * nx + (y - corners[a][1]) * ny,
      );
      const deepest = reach.indexOf(Math.min(...reach));
      const gap = reach[deepest] - 1.2;
      if (gap >= 0) return;
      if (!closest || gap > closest.gap)
        closest = { gap, nx, ny, a: corners[a], b: corners[b], point: pushed.corners[deepest] };
    }
  }
  const { gap, nx, ny, a, b, point } = closest;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const along = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy);
  const at = Math.max(0, Math.min(1, along));
  const push = -gap / (1 + (1 - at) ** 2 + at * at);
  point[0] += nx * push;
  point[1] += ny * push;
  a[0] -= nx * push * (1 - at);
  a[1] -= ny * push * (1 - at);
  b[0] -= nx * push * at;
  b[1] -= ny * push * at;
}

/** A brick stood on end above the neck, leaning a little so that it tumbles. */
function dropped(width, height, index) {
  const lean = [0.05, -0.06, 0.04, -0.05, 0.06][index];
  const [halfWide, halfTall] = [height / 2, width / 2];
  const corners = [
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ].map(([x, y]) => [
    100 + x * halfWide * Math.cos(lean) - y * halfTall * Math.sin(lean),
    -45 + x * halfWide * Math.sin(lean) + y * halfTall * Math.cos(lean),
  ]);
  return { width, height, corners, before: corners.map(([x, y]) => [x, y - 420 * STEP]) };
}

function simulate() {
  const bricks = [];
  const frames = [];
  for (let step = 0; step <= SECONDS / STEP; step += 1) {
    const time = step * STEP;
    const rock = rockAt(time);
    const next = BRICKS[bricks.length];
    if (next && time >= 0.06 + bricks.length * 0.2)
      bricks.push(dropped(next[0], next[1], bricks.length));
    for (const { corners, before } of bricks) {
      corners.forEach((now, corner) => {
        const [vx, vy] = [now[0] - before[corner][0], now[1] - before[corner][1]];
        before[corner] = [now[0], now[1]];
        now[0] += vx * 0.9985;
        now[1] += vy * 0.9985 + GRAVITY * STEP * STEP;
      });
    }
    for (let pass = 0; pass < 14; pass += 1) {
      bricks.forEach(keepShape);
      bricks.forEach((brick, index) =>
        bricks.slice(0, index).forEach((other) => keepApart(brick, other)),
      );
      bricks.forEach((brick) => keepInside(brick, rock));
    }
    if (step % (1 / STEP / FRAMES_PER_SECOND) === 0)
      frames.push({
        time,
        rock,
        bricks: bricks.map(({ corners }) => corners.map((corner) => inJar(corner, rock))),
      });
  }
  return frames;
}

/** Fails if any frame shows a brick through the glass or through another brick. */
function check(frames) {
  for (const { time, bricks } of frames) {
    bricks.forEach((corners, index) => {
      corners.forEach((corner, a) => {
        for (let k = 0; k < 20; k += 1)
          if (pastGlass(between(corner, corners[(a + 1) % 4], k / 20), 2))
            throw new Error(`Brick ${index} is through the glass at ${time.toFixed(2)}s`);
      });
      for (const other of bricks.slice(0, index)) {
        const isApart = [corners, other].some((shape) =>
          shape.some(([ax, ay], a) => {
            const [bx, by] = shape[(a + 1) % 4];
            const reach = (points) =>
              points.map(([x, y]) => (x - ax) * (by - ay) - (y - ay) * (bx - ax));
            const [mine, theirs] = [reach(corners), reach(other)];
            return (
              Math.min(...mine) >= Math.max(...theirs) || Math.min(...theirs) >= Math.max(...mine)
            );
          }),
        );
        if (!isApart) throw new Error(`Brick ${index} overlaps another at ${time.toFixed(2)}s`);
      }
    });
  }
}

const DEGREES = 180 / Math.PI;

/** Each frame's angle, followed from the one before: read alone it flips from 180 to -180, a full spin. */
function turns(shapes) {
  let last = null;
  return shapes.map(([[ax, ay], [bx, by]]) => {
    const angle = Math.atan2(by - ay, bx - ax) * DEGREES;
    const next = last === null ? angle : angle + 360 * Math.round((last - angle) / 360);
    if (last !== null && Math.abs(next - last) > 30)
      throw new Error(`A brick turns ${Math.round(next - last)} degrees in one frame`);
    last = next;
    return next;
  });
}

const place = (corners, [width, height], angle) => {
  const x = corners.reduce((sum, corner) => sum + corner[0] / 4, 0) - width / 2;
  const y = corners.reduce((sum, corner) => sum + corner[1] / 4, 0) - height / 2;
  return `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${angle.toFixed(1)}deg)`;
};

function keyframes(name, values) {
  const lines = values.flatMap((value, index) =>
    index > 0 &&
    index < values.length - 1 &&
    value === values[index - 1] &&
    value === values[index + 1]
      ? []
      : [`  ${((index / (values.length - 1)) * 100).toFixed(1)}% {\n    transform: ${value};\n  }`],
  );
  return `@keyframes ${name} {\n${lines.join("\n")}\n}`;
}

const frames = simulate();
check(frames);
const css = ["/* Generated by `npm run guides:jar`. Do not edit by hand. */"];
BRICKS.forEach((size, index) => {
  const first = frames.find(({ bricks }) => bricks[index]);
  const shapes = frames.map(({ bricks }) => bricks[index] ?? first.bricks[index]);
  const angles = turns(shapes);
  const places = shapes.map((corners, frame) => place(corners, size, angles[frame]));
  css.push(
    `.dg-jar__brick-${index} {\n  transform: ${places.at(-1)};\n  animation: dg-jar-brick-${index} ${SECONDS}s linear both;\n}`,
    keyframes(`dg-jar-brick-${index}`, places),
  );
});
css.push(
  `.dg-jar {\n  transform-origin: ${PIVOT_X}px ${FLOOR}px;\n  animation: dg-jar ${SECONDS}s linear both;\n}`,
  keyframes(
    "dg-jar",
    frames.map(
      ({ rock: [angle, shift] }) =>
        `translateX(${shift.toFixed(1)}px) rotate(${(angle * DEGREES).toFixed(1)}deg)`,
    ),
  ),
);
writeFileSync(
  fileURLToPath(new URL("../../apps/web/src/features/guides/pictures/jar.css", import.meta.url)),
  `${css.join("\n")}\n`,
);
