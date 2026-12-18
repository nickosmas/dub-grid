import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { IndicatorType } from "@/types";
import { NOTE_DOT_SIZE, NOTE_LANE_HEIGHT, NOTE_LANE_INSET, noteMarksWidth } from "./badges";
import {
  NoteDot,
  NoteDots,
  overlayNoteDotsWidth,
  splitNoteMarks,
  type ScheduleNoteMark,
} from "./noteDots";

const indicatorTypes: IndicatorType[] = [
  { id: 1, orgId: "org-1", name: "Float", color: "#ff0000", sortOrder: 1 },
];

describe("NoteDots placement", () => {
  it("lays a pill's dots in a right-aligned strip by default, in the pill's flow", () => {
    const { container } = render(
      <NoteDots
        marks={[{ indicatorTypeId: 1, state: "published" }]}
        indicatorTypes={indicatorTypes}
        style={{ paddingRight: 3 }}
      />,
    );
    const dots = container.querySelector<HTMLElement>("[data-note-dots]")!;
    expect(dots.dataset.noteDots).toBe("lane");
    expect(dots.style.position).toBe("");
    expect(dots.style.height).toBe(`${NOTE_LANE_HEIGHT}px`);
    expect(dots.style.alignSelf).toBe("stretch");
    expect(dots.style.justifyContent).toBe("flex-end");
    expect(dots.style.paddingRight).toBe("3px");
    expect(container.querySelector("[data-note-mark=published]")).not.toBeNull();
  });
  it("sets overlay dots in the positioned pill's bottom-right corner, taking no room", () => {
    const { container, getByLabelText } = render(
      <NoteDots
        marks={[{ indicatorTypeId: 1, state: "published" }]}
        indicatorTypes={indicatorTypes}
        placement="overlay"
        dotSize={7}
      />,
    );
    const dots = container.querySelector<HTMLElement>("[data-note-dots]")!;
    expect(dots.dataset.noteDots).toBe("overlay");
    expect(dots.style.position).toBe("absolute");
    expect(dots.style.right).toBe(`${NOTE_LANE_INSET}px`);
    expect(dots.style.bottom).toBe(`${NOTE_LANE_INSET}px`);
    expect(getByLabelText("Float")).toBe(dots);
    const mark = container.querySelector<HTMLElement>("[data-note-mark=published]")!;
    expect(mark.style.width).toBe("7px");
    expect(mark).toHaveStyle({ background: "#ff0000" });
  });

  it("lets a pill move its overlay dots off the default inset", () => {
    const { container } = render(
      <NoteDots
        marks={[{ indicatorTypeId: 1, state: "published" }]}
        indicatorTypes={indicatorTypes}
        placement="overlay"
        style={{ right: 4, bottom: 4 }}
      />,
    );
    const dots = container.querySelector<HTMLElement>("[data-note-dots]")!;
    expect(dots.style.right).toBe("4px");
    expect(dots.style.bottom).toBe("4px");
  });
});

describe("splitNoteMarks", () => {
  const mark = (indicatorTypeId: number): ScheduleNoteMark => ({
    indicatorTypeId,
    state: "published",
  });

  it("shows every note up to two", () => {
    expect(splitNoteMarks([])).toEqual({ shown: [], hidden: 0 });
    expect(splitNoteMarks([mark(1), mark(2)])).toEqual({ shown: [mark(1), mark(2)], hidden: 0 });
  });

  it("keeps the first two and counts the rest", () => {
    const marks = [1, 2, 3, 4, 5].map(mark);
    expect(splitNoteMarks(marks)).toEqual({ shown: [mark(1), mark(2)], hidden: 3 });
  });
});

describe("NoteDots corner dots", () => {
  const types: IndicatorType[] = [
    { id: 1, orgId: "org-1", name: "Readings", color: "#ff2600", sortOrder: 1 },
    { id: 2, orgId: "org-1", name: "Shower", color: "#2563eb", sortOrder: 2 },
    { id: 3, orgId: "org-1", name: "Float", color: "#1d9e75", sortOrder: 3 },
    { id: 4, orgId: "org-1", name: "Charge", color: "#7c3aed", sortOrder: 4 },
    { id: 5, orgId: "org-1", name: "Overtime", color: "#ea580c", sortOrder: 5 },
  ];
  const published = (count: number): ScheduleNoteMark[] =>
    types.slice(0, count).map((type) => ({ indicatorTypeId: type.id, state: "published" }));
  const dots = (container: HTMLElement) => [
    ...container.querySelectorAll<HTMLElement>("[data-note-mark]"),
  ];

  it("fills a published note with its colour and rims it in the pill's text colour", () => {
    const { container, getByLabelText } = render(
      <NoteDots marks={published(1)} indicatorTypes={types} rimColor="#0e5c66" />,
    );
    const [dot] = dots(container);
    expect(getByLabelText("Readings")).toBeInTheDocument();
    expect(dots(container)).toHaveLength(1);
    expect(dot.dataset.noteMark).toBe("published");
    expect(dot).toHaveStyle({ background: "#ff2600" });
    expect(dot.style.boxShadow).toBe("rgb(14, 92, 102) 0px 0px 0px 1px inset");
  });

  it("draws two notes as two dots and no count", () => {
    const { container, getByLabelText } = render(
      <NoteDots marks={published(2)} indicatorTypes={types} />,
    );
    expect(dots(container)).toHaveLength(2);
    expect(container.querySelector("[data-note-more]")).toBeNull();
    expect(getByLabelText("2 notes: Readings, Shower")).toBeInTheDocument();
  });

  it("draws two dots and counts the rest, while naming every note", () => {
    const { container, getByLabelText } = render(
      <NoteDots marks={published(5)} indicatorTypes={types} rimColor="#0e5c66" />,
    );
    const more = container.querySelector<HTMLElement>("[data-note-more]")!;
    expect(dots(container)).toHaveLength(2);
    expect(more.dataset.noteMore).toBe("3");
    expect(more.textContent).toBe("+3");
    expect(more).toHaveStyle({ color: "#0e5c66" });
    expect(
      getByLabelText("5 notes: Readings, Shower, Float, Charge, Overtime"),
    ).toBeInTheDocument();
  });

  it("draws every state at the same size, its ring inside the dot", () => {
    const { container } = render(
      <NoteDots
        marks={[
          { indicatorTypeId: 1, state: "published" },
          { indicatorTypeId: 2, state: "draft_added" },
        ]}
        indicatorTypes={types}
      />,
    );
    const added = render(
      <NoteDots
        marks={[{ indicatorTypeId: 3, state: "published_added" }]}
        indicatorTypes={types}
      />,
    );
    const all = [...dots(container), ...dots(added.container)];
    expect(all.map((dot) => dot.dataset.noteMark)).toEqual([
      "published",
      "draft_added",
      "published_added",
    ]);
    for (const dot of all) {
      expect(dot.style.width).toBe(`${NOTE_DOT_SIZE}px`);
      expect(dot.style.height).toBe(`${NOTE_DOT_SIZE}px`);
      expect(dot.style.boxShadow).toMatch(/(^inset | inset$)/);
    }
  });

  it("draws a draft hollow in its colour, lightened on a dark pill", () => {
    const draft: ScheduleNoteMark[] = [{ indicatorTypeId: 1, state: "draft_added" }];
    const light = render(<NoteDots marks={draft} indicatorTypes={types} rimColor="#000" />);
    const [lightDot] = dots(light.container);
    expect(lightDot.style.backgroundColor).toBe("transparent");
    expect(lightDot.style.boxShadow).toBe("rgb(255, 38, 0) 0px 0px 0px 1.75px inset");
    expect(light.getByLabelText("Readings · Added, not published")).toBeInTheDocument();
    light.unmount();

    const dark = render(<NoteDots marks={draft} indicatorTypes={types} isDark />);
    expect(dots(dark.container)[0].style.boxShadow).toBe(
      "rgb(255, 125, 102) 0px 0px 0px 1.75px inset",
    );
  });

  it("rings a note the last publish added in the publish green", () => {
    const { container, getByLabelText } = render(
      <NoteDots
        marks={[{ indicatorTypeId: 1, state: "published_added" }]}
        indicatorTypes={types}
      />,
    );
    const [dot] = dots(container);
    expect(dot).toHaveStyle({ background: "#ff2600" });
    expect(dot.style.boxShadow).toBe("rgba(22, 163, 74, 0.94) 0px 0px 0px 1.75px inset");
    expect(getByLabelText("Readings · Added in the last publish")).toBeInTheDocument();
  });

  it("sizes the count to a smaller dot", () => {
    const { container } = render(
      <NoteDots marks={published(3)} indicatorTypes={types} placement="overlay" dotSize={6} />,
    );
    expect(dots(container)).toHaveLength(2);
    expect(container.querySelector<HTMLElement>("[data-note-more]")!.style.fontSize).toBe("6px");
  });
});

describe("noteMarksWidth", () => {
  it("claims a dot per note up to two, and a dot's room for the count", () => {
    expect(noteMarksWidth(0)).toBe(0);
    expect(noteMarksWidth(1)).toBe(9);
    expect(noteMarksWidth(2)).toBe(21);
    expect(noteMarksWidth(5)).toBe(33);
  });
});

describe("overlayNoteDotsWidth", () => {
  it("claims nothing without notes", () => {
    expect(overlayNoteDotsWidth(0, 7)).toBe(0);
  });

  it("claims the dots, their gap and the corner inset on both sides", () => {
    expect(overlayNoteDotsWidth(1, 7)).toBe(7 + 2 * NOTE_LANE_INSET);
    expect(overlayNoteDotsWidth(2, 7)).toBe(7 + 2 + 7 + 2 * NOTE_LANE_INSET);
  });

  it("adds the count's room past two notes", () => {
    expect(overlayNoteDotsWidth(3, 7)).toBeGreaterThan(overlayNoteDotsWidth(2, 7));
  });
});

describe("NoteDot", () => {
  it("draws one note in its colour, falling back to the muted text colour", () => {
    const { container } = render(
      <>
        <NoteDot color="#123456" size={10} />
        <NoteDot color={undefined} />
      </>,
    );
    const [named, unknown] = container.querySelectorAll<HTMLElement>("[data-note-mark]");
    expect(named).toHaveStyle({ background: "#123456" });
    expect(named.style.width).toBe("10px");
    expect(unknown.style.background).toBe("var(--dg-color-text-muted)");
  });
});
