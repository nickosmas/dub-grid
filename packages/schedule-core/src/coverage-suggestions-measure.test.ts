import { describe, expect, it } from "vitest";
import { computeCoverageCategorySnapshots } from "./coverage";
import { measureCoverageChange, type CoverageDayOverride } from "./coverage-suggestions";
import {
  DATE_KEYS,
  DAY_CN,
  DAY_MA,
  EVE_SC,
  ROW_CN,
  ROW_MA,
  buildWorld,
  toDay,
  type Week,
  type WorldDay,
} from "./coverage-suggestions.fixture";
import { formatLocalDateKey, parseLocalDateKey } from "./dates";

const MON = "2026-10-26";

describe("measureCoverageChange", () => {
  it("closes a gap when a person is added", () => {
    const world = buildWorld({ draft: { [`ana|${MON}`]: { work: [DAY_MA] } } });
    const result = measureCoverageChange(world, [
      { employeeId: "ben", dateKey: MON, side: "draft", day: toDay({ work: [DAY_MA] }) },
    ]);

    expect(result.effects).toEqual([
      expect.objectContaining({
        rowKey: ROW_MA,
        dateKey: MON,
        past: false,
        draftBefore: expect.objectContaining({ actual: 1, required: 2 }),
        draftAfter: expect.objectContaining({ actual: 2, required: 2 }),
      }),
    ]);
    expect(result).toMatchObject({ closes: 1, opens: 0, filled: 1, worsened: 0, clearsOver: 0 });
  });

  it("opens a gap when a person is removed", () => {
    const world = buildWorld({
      draft: { [`ana|${MON}`]: { work: [DAY_MA] }, [`ben|${MON}`]: { work: [DAY_MA] } },
    });
    const result = measureCoverageChange(world, [
      { employeeId: "ben", dateKey: MON, side: "draft", day: toDay({}) },
    ]);

    expect(result).toMatchObject({ closes: 0, opens: 1, filled: 0, worsened: 1 });
  });

  it("fills half a gap with a mentored person", () => {
    const world = buildWorld({ draft: {} });
    const result = measureCoverageChange(world, [
      {
        employeeId: "ana",
        dateKey: MON,
        side: "draft",
        day: toDay({ work: [DAY_MA], mentored: [DAY_MA] }),
      },
    ]);

    expect(result).toMatchObject({ closes: 0, filled: 0.5 });
  });

  it("reports every row a change counts in", () => {
    const world = buildWorld({
      draft: {
        [`ana|${MON}`]: { work: [DAY_MA] },
        [`ben|${MON}`]: { work: [DAY_MA] },
        [`cat|${MON}`]: { work: [DAY_MA] },
      },
    });
    const result = measureCoverageChange(world, [
      { employeeId: "cat", dateKey: MON, side: "draft", day: toDay({ work: [DAY_CN] }) },
    ]);

    expect(result.effects.map((effect) => effect.rowKey).sort()).toEqual([ROW_CN, ROW_MA].sort());
    expect(result).toMatchObject({ closes: 1, clearsOver: 1, opens: 0 });
  });

  it("changes only the published side for a published override", () => {
    const world = buildWorld({ draft: { [`ana|${MON}`]: { work: [DAY_MA] } } });
    const result = measureCoverageChange(world, [
      { employeeId: "ben", dateKey: MON, side: "published", day: toDay({ work: [DAY_MA] }) },
    ]);

    expect(result.effects).toEqual([
      expect.objectContaining({
        rowKey: ROW_MA,
        draftBefore: expect.objectContaining({ actual: 1 }),
        draftAfter: expect.objectContaining({ actual: 1 }),
        publishedBefore: expect.objectContaining({ actual: 1 }),
        publishedAfter: expect.objectContaining({ actual: 2 }),
      }),
    ]);
    expect(result).toMatchObject({ closes: 0, filled: 0 });
  });

  it("reports a started cell but counts nothing for it", () => {
    const world = buildWorld({ draft: {}, startedDateKeys: [MON] });
    const result = measureCoverageChange(world, [
      { employeeId: "ana", dateKey: MON, side: "draft", day: toDay({ work: [DAY_MA] }) },
    ]);

    expect(result.effects).toHaveLength(1);
    expect(result.effects[0].past).toBe(true);
    expect(result).toMatchObject({ closes: 0, opens: 0, filled: 0 });
  });

  it("returns nothing for no overrides", () => {
    expect(measureCoverageChange(buildWorld({ draft: {} }), [])).toEqual({
      effects: [],
      closes: 0,
      opens: 0,
      filled: 0,
      worsened: 0,
      clearsOver: 0,
    });
  });

  it("counts every change exactly as a full recount does", () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const people = ["ana", "ben", "cat", "dan", "eve"];
    const shapes: WorldDay[] = [
      {},
      { work: [DAY_MA] },
      { work: [DAY_CN] },
      { work: [EVE_SC] },
      { work: [DAY_MA], mentored: [DAY_MA] },
      { work: [DAY_CN, EVE_SC] },
      { absence: 7 },
    ];
    const pick = () => shapes[Math.floor(random() * shapes.length)];
    for (let round = 0; round < 40; round += 1) {
      const draft: Week = {};
      for (const person of people) {
        for (const dateKey of DATE_KEYS) draft[`${person}|${dateKey}`] = pick();
      }
      const world = buildWorld({ draft });
      const overrides: CoverageDayOverride[] = Array.from(
        { length: 1 + Math.floor(random() * 3) },
        () => ({
          employeeId: people[Math.floor(random() * people.length)],
          dateKey: DATE_KEYS[Math.floor(random() * DATE_KEYS.length)],
          side: "draft" as const,
          day: toDay(pick()),
        }),
      );
      const changed = new Map(
        overrides.map((override) => [`${override.employeeId}|${override.dateKey}`, override.day]),
      );
      const dayAfter = (employeeId: string, date: Date) =>
        changed.get(`${employeeId}|${formatLocalDateKey(date)}`) ??
        world.draftDay(employeeId, formatLocalDateKey(date));
      const recount = computeCoverageCategorySnapshots({
        ...world.coverage,
        dates: [...new Set(overrides.map((override) => override.dateKey))].map(parseLocalDateKey),
        assignmentIdsForKey: (employeeId, date) => dayAfter(employeeId, date).assignmentIds,
        coverageCreditForKey: (employeeId, date, assignmentId) =>
          dayAfter(employeeId, date).mentoredAssignmentIds.includes(assignmentId)
            ? world.mentoredCredit
            : 1,
      });

      const { effects } = measureCoverageChange(world, overrides);
      const effectOf = new Map(
        effects.map((effect) => [`${effect.rowKey}|${effect.dateKey}`, effect]),
      );
      for (const snapshot of recount) {
        const key = `${snapshot.rowKey}|${formatLocalDateKey(snapshot.date)}`;
        const effect = effectOf.get(key);
        const before = world.matrix.rows.find((row) => row.rowKey === snapshot.rowKey)?.cells[
          DATE_KEYS.indexOf(formatLocalDateKey(snapshot.date))
        ]?.draft;
        if (effect) {
          expect(effect.draftAfter.actual).toBe(snapshot.status.actual);
          expect(effect.draftAfter.isMet).toBe(snapshot.status.isMet);
        } else {
          expect(snapshot.status.actual).toBe(before?.actual);
        }
      }
    }
  });
});
