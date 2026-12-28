import { boxOf, panelCrop } from "./screens.mjs";

/** Clear space around what a picture shows. */
export const MARGIN = 20;

/** From a heading down to the end of what follows it, or as far as `height`. */
export async function takeBelow(page, take, name, { from, to, height = Infinity }) {
  const [left, top, width] = await boxOf(page, from);
  const [, lastTop, lastWidth, lastHeight] = await page
    .locator(to)
    .last()
    .boundingBox()
    .then((box) => [box.x, box.y, box.width, box.height]);
  await take(name, {
    crop: [
      left - MARGIN,
      top - MARGIN,
      Math.max(width, lastWidth) + MARGIN * 2,
      Math.min(height, lastTop + lastHeight - top + MARGIN * 2),
    ].map(Math.round),
  });
}

/** The window that is open, or as much of it as `height` holds. */
export async function takeWindow(page, take, name, height = Infinity) {
  // Whichever window was taken before may still be behind this one.
  await page.locator("[data-capture-dialog]").evaluateAll((windows) => {
    for (const window of windows) delete window.dataset.captureDialog;
  });
  // One that is still closing can be named and then go.
  const { root } = await panelCrop(page).catch(() => panelCrop(page));
  const [x, y, width, whole] = await boxOf(page, root);
  await take(name, { crop: [x, y, width, Math.min(whole, height)], root });
}
