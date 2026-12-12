import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { firstFitScale, MIN_FIT_SCALE, needsBreak, useFitLines } from "./useFitLines";

describe("firstFitScale", () => {
  it("keeps text that fits its lines at full size", () => {
    expect(firstFitScale(1, 2)).toBe(1);
    expect(firstFitScale(2, 2)).toBe(1);
  });

  it("shrinks by how far over the lines run", () => {
    expect(firstFitScale(3, 2)).toBe(0.66);
    expect(firstFitScale(4, 2)).toBe(0.5);
  });

  it("stops at the floor", () => {
    expect(firstFitScale(9, 2)).toBe(MIN_FIT_SCALE);
  });
});

describe("needsBreak", () => {
  it("keeps a greeting that fits on one line on one line", () => {
    expect(needsBreak(1)).toBe(false);
  });

  it("breaks before the name once the words take two lines", () => {
    expect(needsBreak(2)).toBe(true);
  });
});

describe("useFitLines", () => {
  const LINE = 38;
  function Greeting({ text }: { text: string }) {
    const ref = useFitLines<HTMLHeadingElement>(text, 2, LINE);
    return (
      <h1 ref={ref}>
        {text} <br data-fit-break="" />
        Nico
      </h1>
    );
  }
  // jsdom lays nothing out: a heading is one line per 20 characters of its
  // text, plus one for a break that shows.
  function measure(this: HTMLElement) {
    const br = this.querySelector<HTMLElement>("br");
    const chars = (this.textContent ?? "").length;
    const lines = Math.ceil(chars / 20) + (br && br.style.display !== "none" ? 1 : 0);
    const scale = Number(this.style.getPropertyValue("--fit-scale") || 1);
    return { height: lines * LINE * scale, width: 300 } as DOMRect;
  }

  it("shows a short greeting and the name on one line", () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(measure);
    const { container } = render(<Greeting text="Hello," />);
    expect(container.querySelector("br")?.style.display).toBe("none");
    spy.mockRestore();
  });

  it("puts the name on its own line when the greeting runs long", () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(measure);
    const { container } = render(<Greeting text="Happy first day of fall," />);
    expect(container.querySelector("br")?.style.display).toBe("");
    spy.mockRestore();
  });
});
