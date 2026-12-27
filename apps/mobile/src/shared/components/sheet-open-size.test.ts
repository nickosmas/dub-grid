import { describe, expect, it } from "vitest";
import {
  isFoldingPhone,
  isSheetMeasurement,
  reachesSideColumn,
  sheetOpenSize,
  type SheetOpenSizeInput,
} from "./sheet-open-size";

const base: SheetOpenSizeInput = {
  isIos: true,
  floating: true,
  sizes: { header: 60, content: 300, footer: 0 },
  hasFooter: false,
  bottomInset: 34,
  topInset: 60,
  windowHeight: 900,
  scrollable: true,
  expandable: false,
  androidResizable: null,
};

describe("sheetOpenSize", () => {
  it("opens a scrolling iOS sheet at its content's height", () => {
    // grabber 16 + header 60 + content 300 - one inset 34 + gap 8
    expect(sheetOpenSize(base)).toEqual({
      naturalHeight: 350,
      overflows: false,
      resizable: true,
      snapPoints: [350],
    });
  });

  it("takes two insets off before iOS 26, where the system adds one below", () => {
    expect(sheetOpenSize({ ...base, floating: false }).naturalHeight).toBe(316);
  });

  it("counts a bar footer's height instead of the inset", () => {
    const size = sheetOpenSize({
      ...base,
      hasFooter: true,
      sizes: { ...base.sizes, footer: 80 },
    });
    expect(size.naturalHeight).toBe(464);
  });

  it("offers full height too when the sheet can expand", () => {
    expect(sheetOpenSize({ ...base, expandable: true }).snapPoints).toEqual([350, "100%"]);
  });

  it("opens full height when the content is taller than the screen", () => {
    const size = sheetOpenSize({ ...base, sizes: { ...base.sizes, content: 2000 } });
    expect(size.overflows).toBe(true);
    expect(size.snapPoints).toEqual(["100%"]);
  });

  it("opens at a share of the screen before the content is measured", () => {
    const size = sheetOpenSize({ ...base, sizes: { header: 0, content: 0, footer: 0 } });
    expect(size.naturalHeight).toBe(0);
    expect(size.snapPoints).toEqual([630]);
  });

  it("sizes a sheet that doesn't scroll to its content, with no detent", () => {
    expect(sheetOpenSize({ ...base, scrollable: false })).toMatchObject({
      resizable: false,
      snapPoints: undefined,
    });
  });

  // A wide screen's form sheet is narrower than the window, and only a detent
  // sheet tells React Native its width.
  it("gives a sheet that doesn't scroll a detent at its content's height on a wide screen", () => {
    expect(sheetOpenSize({ ...base, scrollable: false, wide: true })).toMatchObject({
      resizable: true,
      snapPoints: [350],
    });
  });

  // Sized to its content closed and by a detent open, the sheet stopped taking
  // touches when the phone opened with it showing.
  it("sizes a folding phone's sheet the same way closed as open", () => {
    for (const wide of [false, true]) {
      expect(sheetOpenSize({ ...base, scrollable: false, folding: true, wide })).toMatchObject({
        resizable: true,
        snapPoints: [350],
      });
    }
  });

  // A gate (the privacy choice) hides its grabber, and with it the space
  // `@expo/ui` puts above the content.
  it("counts no grabber space for a gate's detent", () => {
    const gate = {
      ...base,
      scrollable: false,
      wide: true,
      grabber: false,
      hasFooter: true,
      sizes: { header: 60, content: 300, footer: 80 },
    };
    // header 60 + content 300 + footer 80 + gap 8
    expect(sheetOpenSize(gate).snapPoints).toEqual([448]);
  });

  it("drops the footer's bleed and the gap under it from a gate's detent", () => {
    const gate = {
      ...base,
      scrollable: false,
      wide: true,
      grabber: false,
      footerBleed: 34,
      hasFooter: true,
      sizes: { header: 60, content: 300, footer: 80 },
    };
    // header 60 + content 300 + footer 80, less the 34 it runs into the inset
    expect(sheetOpenSize(gate).snapPoints).toEqual([406]);
  });

  it("leaves Android's sizing alone on a wide screen", () => {
    const android = { ...base, isIos: false, floating: false, scrollable: false, wide: true };
    expect(sheetOpenSize(android)).toMatchObject({ resizable: false, snapPoints: undefined });
  });

  it("keeps Android sized to its content unless it overflows", () => {
    const android = { ...base, isIos: false, floating: false };
    expect(sheetOpenSize(android)).toMatchObject({ resizable: false, snapPoints: undefined });
    expect(sheetOpenSize({ ...android, sizes: { ...base.sizes, content: 2000 } })).toMatchObject({
      resizable: true,
      snapPoints: ["100%"],
    });
  });

  it("holds Android's first choice while the sheet shows", () => {
    const android = { ...base, isIos: false, floating: false };
    expect(sheetOpenSize({ ...android, androidResizable: true })).toMatchObject({
      resizable: true,
      snapPoints: ["100%"],
    });
    expect(
      sheetOpenSize({
        ...android,
        androidResizable: false,
        sizes: { ...base.sizes, content: 2000 },
      }),
    ).toMatchObject({ resizable: false });
  });
});

describe("isFoldingPhone", () => {
  const phone = { isIos: true, isPad: false };

  it("knows the iPhone Duo closed, open and held tall", () => {
    for (const [windowWidth, windowHeight] of [
      [466, 678],
      [951, 669],
      [669, 951],
    ]) {
      expect(isFoldingPhone({ ...phone, windowWidth, windowHeight })).toBe(true);
    }
  });

  it("leaves every other phone, iPad and Android alone", () => {
    expect(isFoldingPhone({ ...phone, windowWidth: 402, windowHeight: 874 })).toBe(false);
    expect(isFoldingPhone({ ...phone, windowWidth: 375, windowHeight: 667 })).toBe(false);
    const square = { windowWidth: 744, windowHeight: 1133 };
    expect(isFoldingPhone({ isIos: true, isPad: true, ...square })).toBe(false);
    expect(isFoldingPhone({ isIos: false, isPad: false, ...square })).toBe(false);
  });
});

describe("isSheetMeasurement", () => {
  // Measured on the open iPhone Duo: 951 points wide, its form sheet 653.
  it("skips a part laid out at the window's width, before a wide sheet has a size", () => {
    expect(isSheetMeasurement({ wide: true, windowWidth: 951, width: 951 })).toBe(false);
  });

  it("takes a part laid out at the sheet's own width", () => {
    expect(isSheetMeasurement({ wide: true, windowWidth: 951, width: 653 })).toBe(true);
  });

  it("takes a phone's, whose sheet is as wide as the window", () => {
    expect(isSheetMeasurement({ wide: false, windowWidth: 402, width: 402 })).toBe(true);
  });
});

describe("reachesSideColumn", () => {
  const closedDuo = { windowHeight: 678, keyboardHeight: 0 };

  it("holds a tall sheet clear of the camera", () => {
    expect(reachesSideColumn({ ...closedDuo, sheetHeight: 660 })).toBe(true);
  });

  it("leaves a short sheet its full width", () => {
    expect(reachesSideColumn({ ...closedDuo, sheetHeight: 320 })).toBe(false);
  });

  it("counts the keyboard that lifts a short sheet into the column", () => {
    expect(reachesSideColumn({ ...closedDuo, sheetHeight: 320, keyboardHeight: 300 })).toBe(true);
  });

  it("waits for the sheet to be measured", () => {
    expect(reachesSideColumn({ ...closedDuo, sheetHeight: 0 })).toBe(false);
  });
});
