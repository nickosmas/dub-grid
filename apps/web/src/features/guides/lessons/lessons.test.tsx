import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addPersonLesson } from "./add-person";
import { autoBuildLesson } from "./auto-build";
import { copyShiftLesson } from "./copy-shift";
import { fillDayLesson } from "./fill-day";
import { canUse, isStepDone, partCount, pressFor, type LessonStep } from "./lesson";
import { LessonSteps } from "./LessonSteps";

const point = (name: string, text = "") => {
  const element = document.createElement("button");
  element.dataset.tour = name;
  element.textContent = text;
  document.body.append(element);
  return element;
};

beforeEach(() => {
  window.scrollBy = vi.fn();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(100, 100, 200, 40),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.querySelectorAll("body > button[data-tour]").forEach((element) => element.remove());
});

it("teaches schedule notes only to someone who can add them", () => {
  const idsOf = (canAddNotes: boolean) => fillDayLesson({ canAddNotes }).steps.map(({ id }) => id);
  expect(idsOf(true)).toContain("note");
  expect(idsOf(false)).not.toContain("note");
});

describe("isStepDone", () => {
  it("knows something appeared, left or changed", () => {
    const week = point("week", "Dec 20 - 26");
    expect(isStepDone({ appears: "week" }, null)).toBe(true);
    expect(isStepDone({ appears: "panel" }, null)).toBe(false);
    expect(isStepDone({ leaves: ["panel"] }, null)).toBe(true);
    expect(isStepDone({ leaves: ["panel", "week"] }, null)).toBe(false);
    expect(isStepDone({ changes: "week" }, "Dec 20 - 26")).toBe(false);
    week.textContent = "Dec 27 - Jan 2";
    expect(isStepDone({ changes: "week" }, "Dec 20 - 26")).toBe(true);
  });

  it("doesn't take a page being redrawn for a change", () => {
    expect(isStepDone({ changes: "week" }, "Dec 20 - 26")).toBe(false);
  });
});

describe("pressFor", () => {
  it("right-clicks when that is what opens it", () => {
    const [clicked, menu] = [vi.fn(), vi.fn()];
    const day = point("day");
    day.addEventListener("click", clicked);
    day.addEventListener("contextmenu", menu);
    pressFor({ ...copyShiftLesson.steps[0]!, target: "day", finds: undefined });
    expect(menu).toHaveBeenCalledOnce();
    expect(clicked).not.toHaveBeenCalled();
  });

  it("presses what the ring holds before anything like it elsewhere", () => {
    const [outside, ringed] = [point("other"), point("row")];
    const pressed = vi.fn();
    for (const row of [outside, ringed]) {
      const day = document.createElement("span");
      day.className = "day";
      day.addEventListener("click", () => pressed(row));
      row.append(day);
    }
    const step = {
      id: "day",
      part: "",
      side: "bottom",
      title: "",
      body: "",
      press: ".day",
    } as const;
    pressFor({ ...step, target: "row" });
    pressFor({ ...step, target: "gone" });
    expect(pressed.mock.calls).toEqual([[ringed], [outside]]);
  });
});

describe("a step that is typed", () => {
  it("fills the fields as a person would, and says when the next thing can be used", () => {
    const input = document.createElement("input");
    input.dataset.field = "first-name";
    const typed = vi.fn();
    input.addEventListener("input", typed);
    document.body.append(input);
    pressFor({
      id: "name",
      part: "",
      target: "row",
      side: "bottom",
      title: "",
      body: "",
      fills: { values: { "[data-field='first-name']": "Jamie" }, ready: "save" },
    });
    expect(input.value).toBe("Jamie");
    expect(typed).toHaveBeenCalledOnce();
    input.remove();

    expect(canUse("save")).toBe(false);
    const save = point("save");
    save.disabled = true;
    expect(canUse("save")).toBe(false);
    save.disabled = false;
    save.setAttribute("aria-disabled", "true");
    expect(canUse("save")).toBe(false);
    save.removeAttribute("aria-disabled");
    expect(canUse("save")).toBe(true);
  });
});

describe("addPersonLesson", () => {
  it("asks which kind of person only where Add does", () => {
    const idsOf = (hasAddMenu: boolean) =>
      addPersonLesson({ hasAddMenu, areaNoun: "focus area" }).steps.map(({ id }) => id);
    expect(idsOf(true)).toContain("kind");
    expect(idsOf(false)).not.toContain("kind");
  });
});

describe("autoBuildLesson", () => {
  it("ends with publishing only for someone who can", () => {
    const { steps } = autoBuildLesson({ canPublish: true });
    expect(partCount(steps, steps[0]!)).toBe("1 of 4 · Find the gaps");
    expect(partCount(steps, steps.at(-1)!)).toBe("4 of 4 · Share with staff");

    const reader = autoBuildLesson({ canPublish: false });
    expect(partCount(reader.steps, reader.steps.at(-1)!)).toBe("3 of 3 · Look them over");
    expect(reader.recap.lines[1]).toBe(
      "Staff can’t see the new shifts until the schedule is published.",
    );
  });
});

describe("LessonSteps", () => {
  const STEPS: LessonStep[] = [
    {
      id: "open",
      part: "Open it",
      target: "opener",
      side: "bottom",
      title: "Open the panel",
      body: "",
      done: { appears: "panel" },
    },
    { id: "read", part: "Read it", target: "panel", side: "left", title: "The panel", body: "" },
  ];

  function renderLesson() {
    const onDone = vi.fn();
    const onEnd = vi.fn();
    render(<LessonSteps steps={STEPS} onDone={onDone} onEnd={onEnd} />);
    return { onDone, onEnd };
  }

  it.each(["the person", "Show me"])("goes on once %s has done the step", async (who) => {
    const opener = point("opener");
    opener.addEventListener("click", () => point("panel"));
    const { onDone } = renderLesson();

    expect(await screen.findByText("1 of 2 · Open it")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    if (who === "Show me") fireEvent.click(screen.getByRole("button", { name: "Show me" }));
    else fireEvent.click(opener);

    expect(await screen.findByText("2 of 2 · Read it")).toBeInTheDocument();
    // What was done can't be undone by going back.
    expect(screen.queryByRole("button", { name: "Back" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("ends on Escape without closing what the page has open", async () => {
    point("opener");
    const pageEscape = vi.fn();
    document.addEventListener("keydown", pageEscape);
    const { onEnd } = renderLesson();
    fireEvent.keyDown(await screen.findByText("Open the panel"), { key: "Escape" });
    document.removeEventListener("keydown", pageEscape);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(pageEscape).not.toHaveBeenCalled();
  });

  it("says so when what it needs isn't on the page", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
    renderLesson();
    expect(screen.queryByRole("button", { name: "End lesson" })).not.toBeInTheDocument();
    vi.advanceTimersByTime(6_000);
    expect(await screen.findByText("This step isn’t on the page")).toBeInTheDocument();
  });
});
