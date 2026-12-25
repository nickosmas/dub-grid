import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_STEPS, findNextPress, REQUEST_STILLS } from "./demo-autoplay";
import { applyDemoAction, matchesDemoCondition } from "./landing-demo-state";

const captures = path.resolve(__dirname, "captures");
const readStages = (file: string): { frames: string[]; html: string } =>
  JSON.parse(readFileSync(path.join(captures, file), "utf8"));
const builderStages = readStages("builder-stages.json");
const accessStages = readStages("access-stages.json");
const pictures: Record<string, string> = {
  ...JSON.parse(readFileSync(path.join(captures, "pictures.json"), "utf8")),
  builderStages: builderStages.html,
  accessStages: accessStages.html,
};

describe("landing demo state", () => {
  it("applies every part of an action and keeps the rest", () => {
    expect(applyDemoAction({ trade: "done", card: "claim" }, "claim=&card=none")).toEqual({
      trade: "done",
      claim: "",
      card: "none",
    });
  });

  it("needs every part of a condition, an absent key counting as empty", () => {
    expect(matchesDemoCondition({}, "trade=")).toBe(true);
    expect(matchesDemoCondition({ claim: "waiting" }, "claim=waiting&card=")).toBe(true);
    expect(matchesDemoCondition({ claim: "waiting", card: "none" }, "claim=waiting&card=")).toBe(
      false,
    );
  });
});

describe("landing captures", () => {
  it("start with exactly the pieces their first state shows", () => {
    for (const [name, html] of Object.entries(pictures)) {
      for (const [, condition, rest] of html.matchAll(/data-if="([^"]+)"([^>]*)>/g)) {
        const shown = matchesDemoCondition({}, condition.replaceAll("&amp;", "&"));
        expect(!rest.includes("hidden"), `${name}: ${condition}`).toBe(shown);
      }
    }
  });

  const conditionsOf = (html: string) =>
    [...html.matchAll(/data-if="([^"]+)"/g)].map(([, found]) => found.replaceAll("&amp;", "&"));
  const shownIn = (name: string, state: Record<string, string>) =>
    conditionsOf(pictures[name]).filter((found) => matchesDemoCondition(state, found));

  it("show one page and at most one card on the Requests phones, whatever was pressed", () => {
    for (const trade of ["", "waiting", "done"]) {
      for (const claim of ["", "waiting", "done"]) {
        for (const card of ["", "trade", "claim"]) {
          const state = { trade, claim, card };
          expect(shownIn("staff", state)).toHaveLength(2);
          expect(shownIn("mgr", state)).toHaveLength(card === "" ? 2 : 3);
          const open = shownIn("staff", { trade, claim, mine: card });
          expect(open.length).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it.each([
    ["staff", "staff"],
    ["mgr", "manager"],
  ])("open every past request on the %s phone as its receipt", (name, phone) => {
    const presses = [...pictures[name].matchAll(/data-do="([^"]+)"/g)].map(([, press]) => press);
    const receipts = presses.filter((press) => /Receipt=\d$/.test(press));
    expect(receipts.length).toBeGreaterThan(2);
    for (const receipt of receipts) {
      expect(shownIn(name, applyDemoAction({}, receipt))).toContain(receipt);
    }
    const onPast = shownIn(name, { [`${phone}Past`]: "y" });
    expect(onPast).toContain(`${phone}Past=y`);
    expect(onPast).not.toContain(`${phone}Past=`);
  });

  const isShown = (button: HTMLElement) => button.closest("[hidden]") === null;
  /** Plays the Requests demo, able to press only what `canPress` allows. */
  const playRequests = (canPress: (button: HTMLElement) => boolean, steps: readonly string[]) => {
    const root = document.createElement("div");
    root.innerHTML = `<div id="staff">${pictures.staff}</div><div id="mgr">${pictures.mgr}</div>`;
    const played: string[] = [];
    let state = {};
    const play = (canPressNow: typeof canPress, stepsLeft: readonly string[]) => {
      let left = stepsLeft;
      for (;;) {
        const next = findNextPress(root, left, (button) => isShown(button) && canPressNow(button));
        if (!next) return left;
        played.push(next.step);
        left = left.filter((step) => step !== next.step);
        state = applyDemoAction(state, next.step);
        for (const piece of root.querySelectorAll<HTMLElement>("[data-if]")) {
          piece.hidden = !matchesDemoCondition(state, piece.dataset.if ?? "");
        }
      }
    };
    return { played, left: play(canPress, steps), play };
  };

  it("play the Requests demo to its end, in order, with both phones on screen", () => {
    const { played, left } = playRequests(() => true, DEMO_STEPS.requests);
    expect(left).toEqual([]);
    expect(played).toEqual([...DEMO_STEPS.requests]);
  });

  it("play one stacked phone, then the other once it scrolls in", () => {
    const on = (phone: string) => (button: HTMLElement) => button.closest(`#${phone}`) !== null;
    const { played, left, play } = playRequests(on("staff"), DEMO_STEPS.requests);
    expect(played).toEqual([0, 1, 4, 5].map((step) => DEMO_STEPS.requests[step]));
    expect(play(on("mgr"), left)).toEqual([]);
  });

  it("have a still for each Requests phone, with the answer in sight", () => {
    const answersIn = (name: string, still: string) => {
      const phone = document.createElement("div");
      phone.innerHTML = pictures[name];
      const state = applyDemoAction({}, still);
      for (const piece of phone.querySelectorAll<HTMLElement>("[data-if]")) {
        piece.hidden = !matchesDemoCondition(state, piece.dataset.if ?? "");
      }
      return [...phone.querySelectorAll<HTMLElement>("[data-do]")]
        .filter(isShown)
        .map((button) => button.dataset.do);
    };
    expect(answersIn("staff", REQUEST_STILLS[0])).toContain(DEMO_STEPS.requests[1]);
    expect(answersIn("mgr", REQUEST_STILLS[1])).toContain(DEMO_STEPS.requests[3]);
  });

  /** A demo's picture with only one frame's pieces showing. */
  const frameOf = (stages: typeof builderStages, frame: string) => {
    const picture = document.createElement("div");
    picture.innerHTML = stages.html;
    const number = String(stages.frames.indexOf(frame));
    for (const piece of picture.querySelectorAll<HTMLElement>("[data-frames]")) {
      piece.hidden = !piece.dataset.frames?.split(" ").includes(number);
    }
    return picture;
  };
  const builderAt = (frame: string) => frameOf(builderStages, frame);
  const accessAt = (frame: string) => frameOf(accessStages, frame);

  it("have every button the Builder and access demos press", () => {
    const [first, ...later] = DEMO_STEPS.builder;
    expect(pictures.build).toContain(`data-do="${first}"`);
    ["ready", "built", "draft", "review"].forEach((frame, index) => {
      const next = findNextPress(builderAt(frame), [later[index]!], isShown);
      expect(next?.step, frame).toBe(later[index]);
    });
    const [open, ...presses] = DEMO_STEPS.access;
    expect(pictures.perm).toContain(`data-do="${open}"`);
    presses.forEach((press, index) => {
      const frame = accessStages.frames[index]!;
      expect(findNextPress(accessAt(frame), [press], isShown)?.step, frame).toBe(press);
    });
  });

  it("turn on one more permission with each switch", () => {
    const switchedOn = (frame: string) =>
      [...accessAt(frame).querySelectorAll<HTMLElement>('[role="switch"][aria-checked="true"]')]
        .filter(isShown)
        .map((control) => control.getAttribute("aria-label"));
    expect(switchedOn("edit-0")).toEqual([]);
    expect(switchedOn("edit-1")).toEqual(["Shift requests edit"]);
    expect(switchedOn("edit-2")).toEqual(["Staff edit"]);
  });

  it("fill an empty period, a little more in every planning frame", () => {
    const placed = builderStages.frames
      .filter((frame) => frame.startsWith("plan"))
      .map((frame) => {
        const shown = [...builderAt(frame).querySelectorAll("*")]
          .filter((element) => element.closest("[hidden]") === null)
          .flatMap((element) => [...element.childNodes])
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join("");
        return Number(/(\d+) shifts? placed so far/.exec(shown)?.[1] ?? 0);
      });
    expect(placed.length).toBeGreaterThan(5);
    expect(placed).toEqual([...new Set(placed)].sort((one, other) => one - other));
  });

  it("have nothing that scrolls", () => {
    const css = readFileSync(path.join(captures, "captures.css"), "utf8");
    expect(css).not.toMatch(/overflow(-[xy])?:[^;}]*(auto|scroll)/);
  });

  it("show only invented people and no real organization", () => {
    for (const [name, html] of Object.entries(pictures)) {
      // `.example` can belong to nobody. An address may wrap in a narrow picture.
      const text = html.replace(/<[^>]+>/g, " ").replace(/@willow\s*creek\s*\.\s*exampl\s*e/g, "");
      expect(text.match(/\bQA\b|Kosmas|Calm Haven|Arden Wood|@|localhost/i), name).toBeNull();
      expect(html.match(/<script|<iframe|\son\w+=|javascript:/i), name).toBeNull();
    }
  });
});
