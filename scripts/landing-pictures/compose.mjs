// Merges each picture's light and dark captures into one tree and writes the
// three files the landing page reads.
import fs from "node:fs";
import path from "node:path";

import { BUILDER_STAGES, INHERITED } from "./shared.mjs";

/** What pressing each button in a picture sets, as landing-demo-state.ts reads it. */
const PRESSES = {
  swapAccept: "sw=y",
  swapDecline: "sw=n",
  claim: "cl=y&m2=",
  claimCancel: "cl=&m2=",
  swapApprove: "m1=y",
  swapReject: "m1=n",
  claimApprove: "m2=y",
  claimReject: "m2=n",
  callOffApprove: "m3=y",
  callOffReject: "m3=n",
  build: "b=ready",
  apply: "b=draft",
  publish: "b=pub",
  reset: "b=idle",
};

/** When each part of the staff phone shows, and whether it starts shown. */
const STAFF_SECTIONS = {
  "section-needs-you": ["sw=", true],
  "section-yours": ["sw|cl", false],
  "section-open-shifts": ["cl=", true],
};

const SIDES = ["top", "right", "bottom", "left"];
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const SHORTHANDS = {
  "border-color": SIDES.map((side) => `border-${side}-color`),
  "border-width": SIDES.map((side) => `border-${side}-width`),
  "border-style": SIDES.map((side) => `border-${side}-style`),
  padding: SIDES.map((side) => `padding-${side}`),
  "border-radius": CORNERS.map((corner) => `border-${corner}-radius`),
  overflow: ["overflow-x", "overflow-y"],
  gap: ["row-gap", "column-gap"],
};

const inherited = new Set(INHERITED);
const childrenOf = (node) => node.children ?? node.fragment ?? [];
const escapeText = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttribute = (text) => escapeText(text).replace(/"/g, "&quot;");
const roundNumbers = (value) =>
  value.replace(/(\d+\.\d{2})\d+/g, "$1").replace(/(\d)\.0+(?=\D|$)/g, "$1");
const oneDecimal = (value) => Math.round(value * 10) / 10;

/** Drops wrapping that never happened, and moves gradient fills onto the shape. */
function prepare(node) {
  const drawn = childrenOf(node).filter((child) => child.box && child.box[3] > 0);
  if (node.style?.["flex-wrap"] === "wrap" && drawn.length) {
    const lowestTop = Math.max(...drawn.map((child) => child.box[1]));
    const highestBottom = Math.min(...drawn.map((child) => child.box[1] + child.box[3]));
    if (lowestTop < highestBottom) delete node.style["flex-wrap"];
  }
  if (/url\(/.test(node.style?.fill ?? "")) {
    node.attributes = { ...node.attributes, fill: node.style.fill.replace(/"/g, "") };
    delete node.style.fill;
  }
  childrenOf(node).forEach(prepare);
}

/** React names masks and gradients differently on every run, so number them instead. */
function numberIds(tree) {
  const numbers = new Map();
  const visit = (node, change) => {
    if (node.attributes) change(node.attributes);
    childrenOf(node).forEach((child) => visit(child, change));
  };
  visit(tree, ({ id }) => {
    if (id && !numbers.has(id)) numbers.set(id, `-${numbers.size}`);
  });
  visit(tree, (attributes) => {
    for (const [name, value] of Object.entries(attributes)) {
      const id = name === "id" ? value : /^(?:url\(["']?)?#([^"')]+)/.exec(value)?.[1];
      if (numbers.has(id)) attributes[name] = value.replace(id, numbers.get(id));
    }
  });
}

function tidyStyle(style, isSvg) {
  const tidy = { ...style };
  for (const [shorthand, longhands] of Object.entries(SHORTHANDS)) {
    const values = longhands.map((property) => tidy[property]);
    if (values.some((value) => value == null) || new Set(values).size !== 1) continue;
    longhands.forEach((property) => delete tidy[property]);
    tidy[shorthand] = values[0];
  }
  if (tidy["box-sizing"] === "border-box") delete tidy["box-sizing"];
  if (!isSvg && tidy.flex === "none") delete tidy.flex;
  for (const property of ["-webkit-font-smoothing", "text-wrap-style", "corner-shape"]) {
    delete tidy[property];
  }
  const font = tidy["font-family"];
  if (font && !/monospace/.test(font)) {
    tidy["font-family"] = /DM Sans/.test(font) ? "var(--font-dm-sans)" : "var(--font-sans)";
  }
  for (const property in tidy) tidy[property] = roundNumbers(String(tidy[property]));
  return tidy;
}

/** Spells a shorthand out where the other theme needs its longhands. */
function matchShorthands(light, dark) {
  for (const [shorthand, longhands] of Object.entries(SHORTHANDS)) {
    if ((light[shorthand] != null) === (dark[shorthand] != null)) continue;
    const hasLonghand = (style) => longhands.some((property) => property in style);
    if (!hasLonghand(light) && !hasLonghand(dark)) continue;
    for (const style of [light, dark]) {
      if (style[shorthand] == null) continue;
      for (const property of longhands) style[property] = style[shorthand];
      delete style[shorthand];
    }
  }
}

/** One class per declaration, shared by every picture. */
class Classes {
  #rules = new Map();

  #rule(property, light, dark, pseudo) {
    // Shorthands are written first, so a longhand on the same element wins.
    const order = property in SHORTHANDS ? 0 : 1;
    const key = [order, pseudo, property, light, dark].join("\u0001");
    if (!this.#rules.has(key)) {
      this.#rules.set(key, { order, property, light, dark, pseudo, uses: 0 });
    }
    const rule = this.#rules.get(key);
    rule.uses++;
    return rule;
  }

  for(lightStyle, darkStyle, isSvg, pseudo = "") {
    const light = tidyStyle(lightStyle ?? {}, isSvg);
    const dark = tidyStyle(darkStyle ?? lightStyle ?? {}, isSvg);
    matchShorthands(light, dark);
    const unset = (property) => (inherited.has(property) ? "inherit" : "initial");
    return [...new Set([...Object.keys(light), ...Object.keys(dark)])].map((property) =>
      this.#rule(
        property,
        light[property] ?? unset(property),
        dark[property] ?? unset(property),
        pseudo,
      ),
    );
  }

  /** Names the classes, shortest for the most used, and returns their CSS. */
  css() {
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const rules = [...this.#rules.values()].sort((a, b) => b.uses - a.uses);
    rules.forEach((rule, index) => {
      let name = "";
      let rest = index;
      do {
        name = `${letters}0123456789`[rest % 36] + name;
        rest = Math.floor(rest / 36);
      } while (rest > 0);
      rule.name = `l${name}`;
    });
    return rules
      .sort((a, b) => a.order - b.order)
      .map((rule) => {
        const selector = `.${rule.name}${rule.pseudo}`;
        const light = `${selector}{${rule.property}:${rule.light}}`;
        if (rule.light === rule.dark) return light;
        return `${light}.dark ${selector}{${rule.property}:${rule.dark}}`;
      })
      .join("\n");
  }
}

/** Whether the dark node can be drawn on the light node's element. */
function sameShape(light, dark) {
  if (light.text != null || dark.text != null) return light.text === dark.text;
  if (light.html || dark.html) return light.html === dark.html;
  if (light.when || dark.when) {
    return light.when === dark.when && sameShape(light.node, dark.node);
  }
  if (light.fragment || dark.fragment) {
    return (
      light.fragment?.length === dark.fragment?.length &&
      light.fragment.every((child, index) => sameShape(child, dark.fragment[index]))
    );
  }
  if (light.tag !== dark.tag) return false;
  if (light.tag === "br") return true;
  return (
    JSON.stringify(light.attributes ?? {}) === JSON.stringify(dark.attributes ?? {}) &&
    !light.before === !dark.before &&
    !light.after === !dark.after &&
    childrenOf(light).length === childrenOf(dark).length
  );
}

// Markup is a list of strings and class lists: a class gets its name only once
// every picture has been counted.
class Markup {
  classes = new Classes();
  #pictures = 0;
  #idPrefix = "";
  #permission = null;

  picture(light, dark, { permission } = {}) {
    this.#permission = permission ?? null;
    this.#idPrefix = `l${(this.#pictures++).toString(36)}`;
    return this.#pair(light, dark);
  }

  #pair(light, dark) {
    if (sameShape(light, dark)) return this.#element(light, dark);
    return [...this.#only(light, "landing-light"), ...this.#only(dark, "landing-dark")];
  }

  /** A piece that exists in one theme, such as the sun or the moon. */
  #only(node, themeClass) {
    if (node.fragment) return node.fragment.flatMap((child) => this.#only(child, themeClass));
    if (node.text == null) return this.#element(node, node, themeClass);
    const wrapped = { tag: "span", style: { display: "inline" }, children: [node] };
    return this.#element(wrapped, wrapped, themeClass);
  }

  #element(light, dark, themeClass) {
    if (light.text != null) return [escapeText(light.text)];
    if (light.html) return [...light.html];
    if (light.when) return when(light.when, this.#element(light.node, dark.node), light.shown);
    if (light.fragment) {
      return light.fragment.flatMap((child, index) => this.#pair(child, dark.fragment[index]));
    }
    if (light.tag === "br") return ["<br>"];

    const isSvg = !["span", "button"].includes(light.tag);
    const rules = light.style
      ? [
          ...this.classes.for(light.style, dark.style, isSvg),
          ...(light.before ? this.classes.for(light.before, dark.before, false, "::before") : []),
          ...(light.after ? this.classes.for(light.after, dark.after, false, "::after") : []),
        ]
      : [];
    const darkChildren = childrenOf(dark);
    return [
      `<${light.tag}${this.#attributes(light)}`,
      { rules, isButton: Boolean(light.action), themeClass },
      ">",
      ...childrenOf(light).flatMap((child, index) => this.#pair(child, darkChildren[index])),
      `</${light.tag}>`,
    ];
  }

  #attributes(node) {
    let markup = "";
    for (const [name, value] of Object.entries(node.attributes ?? {})) {
      if (name === "viewbox") continue;
      const prefix = this.#idPrefix;
      const own =
        name === "id"
          ? prefix + value
          : value
              .replace(/url\(["']?#/g, `url(#${prefix}`)
              .replace(/^#/, name.endsWith("href") ? `#${prefix}` : "#");
      markup += ` ${name}="${escapeAttribute(roundNumbers(own))}"`;
    }
    if (!node.action) return markup;
    if (node.action === "permission") {
      const isOn = this.#permission === "perm=";
      return `${markup} type="button" data-do="${this.#permission}" role="switch" aria-checked="${isOn}" aria-label="Publish schedule"`;
    }
    const press = PRESSES[node.action];
    if (!press) throw new Error(`No press is defined for ${node.action}`);
    return `${markup} type="button" data-do="${press}"`;
  }
}

const when = (condition, markup, shown, fades) => [
  `<span data-if="${escapeAttribute(condition)}"${shown ? "" : " hidden"}${fades ? ' data-fade=""' : ""}>`,
  ...markup,
  "</span>",
];

function serialize(markup) {
  return markup
    .map((part) => {
      if (typeof part === "string") return part;
      const classes = part.rules.map((rule) => rule.name);
      if (part.isButton) classes.push("landing-key");
      if (part.themeClass) classes.push(part.themeClass);
      return classes.length ? ` class="${classes.join(" ")}"` : "";
    })
    .join("");
}

const block = (style, child) => ({
  tag: "span",
  style: { display: "block", ...style },
  children: [child],
});

/** A capture cut to its height, moved up to where its crop starts. */
function cropped(capture) {
  return block(
    {
      width: `${oneDecimal(capture.width)}px`,
      height: `${Math.floor(capture.height)}px`,
      "overflow-x": "hidden",
      "overflow-y": "hidden",
    },
    capture.offset ? block({ "margin-top": `${-capture.offset}px` }, capture.tree) : capture.tree,
  );
}

/** Swaps the marked cards for markup, and lets what held them grow. */
function replaceCards(node, cards) {
  if (node.text != null) return false;
  let replaced = false;
  const children = childrenOf(node);
  children.forEach((child, index) => {
    if (cards[child.id]) {
      children[index] = { html: cards[child.id] };
      replaced = true;
    } else if (replaceCards(child, cards)) {
      replaced = true;
    }
  });
  if (replaced && node.style && !node.keepsHeight) delete node.style.height;
  return replaced;
}

function findById(node, id) {
  if (node.text != null || node.html) return undefined;
  for (const child of childrenOf(node)) {
    if (child.id === id) return child;
    const found = findById(child, id);
    if (found) return found;
  }
  return undefined;
}

/** Top and height of each row the grid draws, so the spreadsheet's rows line up. */
function gridRows(capture) {
  const rows = [];
  const visit = (node) => {
    if (node.text != null) return;
    const top = node.box ? node.box[1] - (capture.offset ?? 0) : 0;
    if (node.isRow && top < capture.height) rows.push([top, node.box[3]]);
    childrenOf(node).forEach(visit);
  };
  visit(capture.tree);
  return rows.sort((a, b) => a[0] - b[0]);
}

function buildPictures(read) {
  const load = (name) =>
    ["light", "dark"].map((theme) => {
      const capture = read(theme, name);
      prepare(capture.tree);
      numberIds(capture.tree);
      return capture;
    });
  const markup = new Markup();
  const pictures = {};
  const sizes = {};

  const addWindow = (name) => {
    const [light, dark] = load(name);
    pictures[name] = markup.picture(cropped(light), cropped(dark));
    sizes[name] = [light.width, light.height];
  };
  const card = (name) => {
    const [light, dark] = load(name);
    return markup.picture(light.tree, dark.tree);
  };

  for (const name of ["hero", "day", "hours", "log"]) {
    addWindow(name);
    addWindow(`${name}-m`);
  }
  for (const stage of BUILDER_STAGES) {
    addWindow(`build-${stage}`);
    addWindow(`build-m-${stage}`);
  }

  for (const suffix of ["", "-m"]) {
    const [offLight, offDark] = load(`perm${suffix}-off`);
    const [onLight, onDark] = load(`perm${suffix}-on`);
    sizes[`perm${suffix}`] = [offLight.width, offLight.height];
    const off = markup.picture(cropped(offLight), cropped(offDark), { permission: "perm=y" });
    const on = markup.picture(cropped(onLight), cropped(onDark), { permission: "perm=" });
    pictures[`perm${suffix}`] = [...when("perm=", off, true), ...when("perm=y", on, false)];
  }

  pictures.home = card("home");
  pictures.chg = card("changes");

  const staff = load("staff");
  const staffCards = {
    "staff-swap": card("staff-swap"),
    "staff-claim": card("staff-claim"),
    "staff-yours": [
      '<span class="landing-cards">',
      ...when("sw=y", card("staff-swap-accepted"), false, true),
      ...when("sw=n", card("staff-swap-declined"), false, true),
      ...when("cl=y&m2=", card("staff-claim-waiting"), false, true),
      ...when("cl=y&m2=y", card("staff-claim-approved"), false, true),
      ...when("cl=y&m2=n", card("staff-claim-rejected"), false, true),
      "</span>",
    ],
  };
  for (const { tree } of staff) {
    replaceCards(tree, staffCards);
    const sections = findById(tree, "staff-sections");
    sections.children = sections.children.map((node) => {
      const [condition, shown] = STAFF_SECTIONS[node.id];
      return { when: condition, shown, node };
    });
  }
  pictures.staff = markup.picture(staff[0].tree, staff[1].tree);

  const manager = load("manager");
  const managerCards = {
    "manager-swap": [
      ...when("cl=y&m2=", card("manager-claim"), false, true),
      ...when("cl=y&m2=y", card("manager-claim-approved"), false, true),
      ...when("cl=y&m2=n", card("manager-claim-rejected"), false, true),
      ...when("m1=", card("manager-swap"), true),
      ...when("m1=y", card("manager-swap-approved"), false, true),
      ...when("m1=n", card("manager-swap-rejected"), false, true),
    ],
    "manager-call-off": [
      ...when("m3=", card("manager-call-off"), true),
      ...when("m3=y", card("manager-call-off-approved"), false, true),
      ...when("m3=n", card("manager-call-off-rejected"), false, true),
    ],
  };
  for (const { tree } of manager) replaceCards(tree, managerCards);
  pictures.mgr = markup.picture(manager[0].tree, manager[1].tree);

  const css = markup.classes.css();
  return {
    css,
    sizes,
    pictures: Object.fromEntries(
      Object.entries(pictures).map(([name, parts]) => [name, serialize(parts)]),
    ),
    rows: { wide: gridRows(load("hero")[0]), narrow: gridRows(load("hero-m")[0]) },
  };
}

/** The page's own rules: how far each picture scales at each width. */
function sizingCss({ sizes, rows }) {
  const lines = [
    "/* Generated with the pictures beside it: see README.md. Not edited by hand. */",
    ".landing-page{--landing-hero-fit:1280;--landing-fit:1200;--landing-narrow-fit:350}",
  ];
  const below = (width, rules) => lines.push(`@media(max-width:${width}px){${rules}}`);
  for (let width = 1320; width > 760; width -= 40) {
    below(
      width + 39,
      `.landing-page{--landing-hero-fit:${width - 80};--landing-fit:${Math.min(1200, width - 80)}}`,
    );
  }
  for (let width = 740; width > 320; width -= 20) {
    below(width + 19, `.landing-page{--landing-narrow-fit:${Math.min(width, 460) - 40}}`);
  }
  below(339, ".landing-page{--landing-narrow-fit:280}");

  const size = (name, source, scale) => {
    const [width, height] = [oneDecimal(sizes[source][0]), Math.floor(sizes[source][1])];
    lines.push(
      `.landing-size-${name}{--landing-picture-w:${width};--landing-picture-h:${height};--landing-scale:${scale(width)}}`,
    );
  };
  size("hero", "hero", (width) => `calc(var(--landing-hero-fit)/${width})`);
  for (const name of ["day", "hours", "log", "build"]) {
    const source = name === "build" ? "build-idle" : name;
    size(name, source, (width) => `calc(var(--landing-fit)/${width})`);
  }
  size("perm", "perm", (width) => `min(1,calc(var(--landing-fit)/${width}))`);
  for (const name of ["hero-m", "day-m", "hours-m", "log-m", "build-m"]) {
    const source = name === "build-m" ? "build-m-idle" : name;
    size(name, source, (width) => `calc(var(--landing-narrow-fit)/${width})`);
  }
  size("perm-m", "perm-m", (width) => `calc((var(--landing-narrow-fit) - 32)/${width})`);

  // The spreadsheet's five header rows share the space above the grid's first person.
  const sheetRows = (gridRowList, headerShares) =>
    [
      ...headerShares.map((share) => share * gridRowList[0][0]),
      ...gridRowList.slice(0, 10).map(([, height]) => height),
      52,
      52,
    ]
      .map((height) => `calc(${oneDecimal(height)}px*var(--landing-scale))`)
      .join(" ");
  const compare = (fit, source, height) =>
    `.landing-compare{--landing-scale:calc(var(${fit})/${oneDecimal(sizes[source][0])});width:calc(var(${fit})*1px);height:calc(${height}px*var(--landing-scale))}`;
  lines.push(
    compare("--landing-hero-fit", "hero", Math.floor(sizes.hero[1])),
    `.landing-sheet{grid-template-rows:${sheetRows(rows.wide, [0.16, 0.075, 0.36, 0.23, 0.175])}}`,
    `@media(max-width:760px){${compare("--landing-narrow-fit", "hero-m", 730)}.landing-sheet{grid-template-rows:${sheetRows(rows.narrow, [0.2, 0.1, 0.32, 0.22, 0.16])}}}`,
    ".landing-picture :where(span,button,svg){flex:none;box-sizing:border-box}",
    ".landing-key{appearance:none;margin:0;padding:0;border:0;background:none;font:inherit;letter-spacing:inherit;text-align:inherit;color:inherit;cursor:pointer}",
  );
  return lines.join("\n");
}

export function compose(capturesDirectory, outputDirectory) {
  const read = (theme, name) => {
    const file = path.join(capturesDirectory, theme, `${name}.json`);
    if (!fs.existsSync(file)) {
      throw new Error(`${name} has no ${theme} capture yet. Run the tool once without --only.`);
    }
    return JSON.parse(fs.readFileSync(file, "utf8"));
  };
  const built = buildPictures(read);

  const page = {};
  const laterStages = {};
  for (const [name, html] of Object.entries(built.pictures)) {
    const stage = /^build(-m)?-(\w+)$/.exec(name);
    if (!stage) page[name] = html;
    else if (stage[2] === BUILDER_STAGES[0]) page[`build${stage[1] ?? ""}`] = html;
    else laterStages[name] = html;
  }
  const write = (file, content) =>
    fs.writeFileSync(path.join(outputDirectory, file), `${content}\n`);
  write("captures.css", `${sizingCss(built)}\n${built.css}`);
  write("pictures.json", JSON.stringify(page, null, 2));
  write("builder-stages.json", JSON.stringify(laterStages, null, 2));
}
