// @vitest-environment node
import { describe, expect, it } from "vitest";
import captures from "@/components/landing/captures/pictures.json";
import guides from "@/features/guides/pictures/pictures.json";
import { GROUP_PICTURES } from "../server/pictures";
import { helpPicture, HELP_PICTURES, type HelpPictureName } from "./crops";
import help from "./pictures.json";

interface Screen {
  width: number;
  height: number;
  groups: Record<string, string>;
}

const SCREENS: Record<"guides" | "help", Record<string, Screen>> = { guides, help };
const PIECE =
  /style="left:(-?[\d.]+)px;top:(-?[\d.]+)px;width:([\d.]+)px;height:([\d.]+)px[^>]*>([^<]*)(<svg)?/g;
/** Half a pixel of a border, and the room left after a line of words. */
const SLACK = 2;

/** The words, icons, buttons and chips on a screen; a card or a table may go on past a picture. */
const contentOf = ({ groups }: Screen) =>
  Object.values(groups)
    .flatMap((html) => [...html.matchAll(PIECE)])
    .map(([, left, top, width, height, text, icon]) => ({
      name: text || (icon ? "an icon" : "a box"),
      left: Number(left),
      top: Number(top),
      right: Number(left) + Number(width),
      bottom: Number(top) + Number(height),
    }))
    .filter(
      ({ name, left, top, right, bottom }) =>
        name !== "a box" || (bottom - top <= 60 && right - left <= 400),
    );

const names = Object.keys(HELP_PICTURES) as HelpPictureName[];
const shots = names.flatMap((name) => {
  const { shot, named } = helpPicture(name);
  return [shot, ...(named ? [named] : [])].map((each) => ({ name, ...each }));
});
const crops = shots.flatMap(({ name, from, of, crop, peek }) =>
  from === "phone"
    ? []
    : [
        { label: `${name} (${of})`, screen: SCREENS[from][of], crop },
        ...(peek
          ? [{ label: `${name} (${of}) on a card`, screen: SCREENS[from][of], crop: peek }]
          : []),
      ],
);

describe("the part of a screen a help picture shows", () => {
  it.each(crops)("is on the screen: $label", ({ screen, crop: [left, top, width, height] }) => {
    expect(left + width).toBeLessThanOrEqual(Math.ceil(screen.width));
    expect(top + height).toBeLessThanOrEqual(Math.ceil(screen.height));
  });

  // When a refreshed screen fails this, move the crop's edge to clear what it names.
  it.each(crops)("cuts through nothing: $label", ({ screen, crop: [x, y, width, height] }) => {
    const [right, bottom] = [x + width, y + height];
    const cut = contentOf(screen).filter((piece) => {
      const isAcross = piece.left < right - SLACK && piece.right > x + SLACK;
      const isDown = piece.top < bottom - SLACK && piece.bottom > y + SLACK;
      if (!isAcross || !isDown) return false;
      return (
        piece.left < x - SLACK ||
        piece.top < y - SLACK ||
        piece.right > right + SLACK ||
        piece.bottom > bottom + SLACK
      );
    });
    expect(cut.map((piece) => piece.name)).toEqual([]);
  });

  it("numbers only what is in the picture, a line of the key for each", () => {
    for (const name of names) {
      const { shot, named, key } = helpPicture(name);
      for (const {
        crop: [x, y, width, height],
        points = [],
      } of [shot, ...(named ? [named] : [])]) {
        expect(points.length, name).toBe(key?.length ?? 0);
        for (const [left, top, wide, high] of points) {
          expect(left, name).toBeGreaterThanOrEqual(x);
          expect(top, name).toBeGreaterThanOrEqual(y);
          expect(left + wide, name).toBeLessThanOrEqual(x + width);
          expect(top + high, name).toBeLessThanOrEqual(y + height);
        }
      }
    }
  });

  it("has a phone screen for each phone picture", () => {
    for (const { from, of } of shots) if (from === "phone") expect(captures).toHaveProperty(of);
  });

  it("has a corner for every topic's card, much the same shape", () => {
    for (const { names: chosen } of Object.values(GROUP_PICTURES).flat()) {
      for (const name of chosen) {
        const { shot, named } = helpPicture(name);
        for (const { peek } of [shot, ...(named ? [named] : [])]) {
          expect(peek, name).toBeDefined();
          const shape = peek![3] / peek![2];
          expect(shape, name).toBeGreaterThan(0.34);
          expect(shape, name).toBeLessThan(0.39);
        }
      }
    }
  });
});
