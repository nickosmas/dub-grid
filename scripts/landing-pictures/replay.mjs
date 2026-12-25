import fs from "node:fs";
import path from "node:path";

const FONTS =
  "https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,500..700&family=DM+Mono:wght@400;500&family=Inter:wght@300..800&display=swap";

/** More of a picture than this differing from the app means the capture is wrong. */
const MAX_DIFFERENT_PERCENT = 2.5;
/** Text further than this from where the app draws it looks off center. */
const MAX_TEXT_SHIFT_PX = 1;

const childrenOf = (node) => node.children ?? node.fragment ?? [];
const escapeHtml = (value) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const declarations = (style) =>
  Object.entries(style)
    .map(([property, value]) => `${property}:${value}`)
    .join(";");

/** Draws a captured tree on its own, numbering the elements whose place is known. */
function draw(tree) {
  const css = [];
  const placed = [];
  const texts = [];
  let count = 0;
  const render = (node) => {
    if (node.text != null) {
      // The comment keeps two texts side by side from becoming one.
      if (node.at) texts.push(node);
      return `${node.at ? "<!--text-->" : "<!---->"}${escapeHtml(node.text)}`;
    }
    if (node.fragment) return node.fragment.map(render).join("");
    if (node.tag === "br") return "<br>";
    let attributes = "";
    for (const [name, value] of Object.entries(node.attributes ?? {})) {
      attributes += ` ${name}="${escapeHtml(value)}"`;
    }
    if (node.style) {
      const name = `r${count++}`;
      css.push(`.${name}{${declarations(node.style)}}`);
      if (node.before) css.push(`.${name}::before{${declarations(node.before)}}`);
      if (node.after) css.push(`.${name}::after{${declarations(node.after)}}`);
      attributes += ` class="${node.action ? "button " : ""}${name}"`;
    }
    if (node.box) {
      attributes += ` data-placed="${placed.length}"`;
      placed.push(node);
    }
    return `<${node.tag}${attributes}>${childrenOf(node).map(render).join("")}</${node.tag}>`;
  };
  const html = render(tree);
  return { html, css: css.join("\n"), placed, texts };
}

/** Moves anything that landed off its place back, and returns how it was moved. */
function correctPlaces(boxes) {
  const moves = [];
  for (const element of document.querySelectorAll("[data-placed]")) {
    const computed = getComputedStyle(element);
    if (computed.display === "inline") continue;
    const index = Number(element.dataset.placed);
    const now = element.getBoundingClientRect();
    const right = boxes[index][0] - now.left;
    const down = boxes[index][1] - now.top;
    if (Math.abs(right) < 0.35 && Math.abs(down) < 0.35) continue;
    if (computed.position === "static") element.style.position = "relative";
    const placed = getComputedStyle(element);
    const left = `${((parseFloat(placed.left) || 0) + right).toFixed(1)}px`;
    const top = `${((parseFloat(placed.top) || 0) + down).toFixed(1)}px`;
    Object.assign(element.style, { left, top });
    moves.push({ index, position: placed.position, left, top });
  }
  return moves;
}

/** Text drawn away from its place in the app, and by how much. */
function shiftedTexts([places, limit]) {
  const comments = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
  const shifted = [];
  let index = 0;
  while (comments.nextNode()) {
    if (comments.currentNode.data !== "text") continue;
    const [left, top] = places[index++];
    const text = comments.currentNode.nextSibling;
    const range = document.createRange();
    range.selectNodeContents(text);
    const now = range.getBoundingClientRect();
    if (!now.width) continue;
    const by = [now.left - left, now.top - top];
    if (by.some((distance) => Math.abs(distance) > limit)) {
      shifted.push(`"${text.data.trim()}" by ${by.map((value) => value.toFixed(1)).join(", ")}`);
    }
  }
  return shifted;
}

async function percentDifferent([expected, actual]) {
  const pixels = async (source) => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  };
  const [a, b] = [await pixels(expected), await pixels(actual)];
  if (a.width !== b.width || a.height !== b.height) return 100;
  let different = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const isDifferent = [0, 1, 2].some((channel) => {
      return Math.abs(a.data[i + channel] - b.data[i + channel]) > 24;
    });
    if (isDifferent) different++;
  }
  return (100 * different) / (a.width * a.height);
}

/**
 * Redraws a capture without the app, straightens it, and compares it with the
 * app's own screenshot. Saves the capture, and throws if the two don't match.
 */
export async function verifyAndSave(page, { name, capture, screenshot, directory }) {
  const { width, height, offset = 0 } = capture;
  const clip = { x: 0, y: offset, width, height };
  await page.setViewportSize({ width: Math.ceil(width), height: Math.ceil(offset + height) });
  const { html, css, placed, texts } = draw(capture.tree);
  await page.setContent(
    `<link rel="stylesheet" href="${FONTS}"><style>body{margin:0;background:#fff}.button{appearance:none;background:none;border:0;padding:0;margin:0;font:inherit;color:inherit;letter-spacing:inherit;text-align:inherit}${css}</style>${html}`,
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);

  const moves = await page.evaluate(
    correctPlaces,
    placed.map((node) => node.box),
  );
  for (const { index, position, left, top } of moves) {
    const { style } = placed[index];
    Object.assign(style, { position, left, top });
    delete style.right;
    delete style.bottom;
  }

  const shifted = await page.evaluate(shiftedTexts, [
    texts.map((node) => node.at),
    MAX_TEXT_SHIFT_PX,
  ]);
  if (shifted.length) console.log(`  ${name} moved ${shifted.slice(0, 12).join("; ")}`);

  const redrawn = await page.screenshot({ clip });
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, `${name}.app.png`), screenshot);
  fs.writeFileSync(path.join(directory, `${name}.redrawn.png`), redrawn);
  const asUrl = (image) => `data:image/png;base64,${image.toString("base64")}`;
  const percent = await page.evaluate(percentDifferent, [asUrl(screenshot), asUrl(redrawn)]);
  console.log(`  ${path.basename(directory)} ${name}: ${percent.toFixed(2)}% different`);
  if (percent > MAX_DIFFERENT_PERCENT) {
    throw new Error(
      `${name} doesn't match the app. Compare ${name}.app.png with ${name}.redrawn.png in ${directory}.`,
    );
  }
  fs.writeFileSync(path.join(directory, `${name}.json`), JSON.stringify(capture));
}
