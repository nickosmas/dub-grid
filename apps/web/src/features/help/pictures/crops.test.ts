// @vitest-environment node
import { describe, expect, it } from "vitest";
import guideCrops from "@/features/guides/pictures/crops.json";
import guides from "@/features/guides/pictures/pictures.json";
import { GROUP_PICTURES } from "../server/pictures";
import helpCrops from "./crops.json";
import { HELP_PICTURES, helpShot, type HelpPictureName } from "./crops";
import help from "./pictures.json";

interface Screen {
  width: number;
  height: number;
  groups: Record<string, string>;
}

const SCREENS: Record<"guides" | "help", Record<string, Screen>> = { guides, help };
const PIECE =
  /style="left:(-?[\d.]+)px;top:(-?[\d.]+)px;width:([\d.]+)px;height:([\d.]+)px[^>]*>([^<]*)(<svg)?/g;
/** A border, the room left after a line of words, and a crop's whole pixels. */
const SLACK = 3;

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
/** Each picture and how it looks elsewhere, with short codes and, where that differs, full names. */
const shots = names.flatMap((name) => {
  const codes = helpShot(name);
  const full = helpShot(name, true);
  return (full.of === codes.of ? [codes] : [codes, full])
    .flatMap((shot) => (shot.other ? [shot, shot.other] : [shot]))
    .map((shot) => ({ name, ...shot }));
});
const crops = shots.flatMap(({ name, from, of, crop, corner }) =>
  from === "phone"
    ? []
    : [
        { label: `${name} (${of})`, screen: SCREENS[from][of], crop },
        ...(corner
          ? [{ label: `${name} (${of}) on a card`, screen: SCREENS[from][of], crop: corner }]
          : []),
      ],
);

describe("the part of a screen a help picture shows", () => {
  it.each(crops)("is on the screen: $label", ({ screen, crop: [left, top, width, height] }) => {
    expect(left).toBeGreaterThanOrEqual(0);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(left + width).toBeLessThanOrEqual(Math.ceil(screen.width));
    expect(top + height).toBeLessThanOrEqual(Math.ceil(screen.height));
  });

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

  it("numbers only what is in the picture", () => {
    for (const { name, crop, parts } of shots) {
      const [x, y, width, height] = crop;
      for (const {
        line,
        box: [left, top, wide, high],
      } of parts) {
        expect(left, `${name}: ${line}`).toBeGreaterThanOrEqual(x - 1);
        expect(top, `${name}: ${line}`).toBeGreaterThanOrEqual(y - 1);
        expect(left + wide, `${name}: ${line}`).toBeLessThanOrEqual(x + width + 1);
        expect(top + high, `${name}: ${line}`).toBeLessThanOrEqual(y + height + 1);
      }
    }
  });

  it("shows as much with full names as with short codes", () => {
    for (const name of names) {
      const lines = (isNamed: boolean) => helpShot(name, isNamed).parts.map(({ line }) => line);
      expect(lines(true).sort(), name).toEqual(lines(false).sort());
      const { parts, other } = helpShot(name);
      if (other) expect(other.parts.length, `${name} elsewhere`).toBe(parts.length);
    }
  });

  // A part the app no longer has is null, and leaves the key by itself.
  it("has a line for every part the picture scripts look for, and no other", () => {
    const measured: Record<string, Record<string, { crop: number[]; points?: object }>> = {
      ...guideCrops,
      ...helpCrops,
    };
    for (const name of names) {
      const picture = HELP_PICTURES[name];
      if (picture.from === "phone") continue;
      const lines = "key" in picture && picture.key ? Object.keys(picture.key) : [];
      expect(lines.sort(), name).toEqual(
        Object.keys(measured[picture.of][name].points ?? {}).sort(),
      );
    }
  });

  it("has a corner for every topic's card, much the same shape", () => {
    for (const { names: chosen } of Object.values(GROUP_PICTURES).flat()) {
      for (const name of chosen) {
        for (const { corner } of [helpShot(name), helpShot(name, true)]) {
          expect(corner, name).toBeDefined();
          const shape = corner![3] / corner![2];
          expect(shape, name).toBeGreaterThan(0.34);
          expect(shape, name).toBeLessThan(0.39);
        }
      }
    }
  });
});
