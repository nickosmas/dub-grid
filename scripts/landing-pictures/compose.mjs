// Merges each picture's light and dark captures into one tree and writes the
// four files the landing page reads.
import fs from "node:fs";
import path from "node:path";

import { MANAGER_PAGES, RECEIPTS, STAFF_PAGES } from "./phones/capture.mjs";
import { ACCESS_STAGES, BUILDER_STAGES, INHERITED } from "./shared.mjs";

/** What pressing each button in a picture sets, as landing-demo-state.ts reads it. */
const PRESSES = {
  // `note` is the notification the press sends to the other phone.
  tradeAccept: "trade=waiting&mine=&note=swap-asked",
  tradeDecline: "trade=done&mine=&note=",
  tradeApprove: "trade=done&card=&mine=&note=swap-approved",
  tradeReject: "trade=done&card=&mine=&note=swap-rejected",
  claim: "claim=waiting&mine=&note=claim-asked",
  claimCancel: "claim=&mine=&note=",
  claimApprove: "claim=done&card=&mine=&note=claim-approved",
  claimReject: "claim=&card=&mine=&note=claim-rejected",
  openTrade: "card=trade",
  openClaim: "card=claim",
  closeCard: "card=",
  // The card open on Ava Nguyen's own phone.
  openMyTrade: "mine=trade",
  openMyClaim: "mine=claim",
  closeMine: "mine=",
  // Each phone keeps its own place in Past requests.
  ...Object.fromEntries(
    Object.entries(RECEIPTS).flatMap(([phone, count]) => [
      [`openPast-${phone}`, `${phone}Past=y`],
      [`closePast-${phone}`, `${phone}Past=`],
      [`closeReceipt-${phone}`, `${phone}Receipt=`],
      ...Array.from({ length: count }, (_, index) => [
        `openReceipt-${phone}-${index + 1}`,
        `${phone}Receipt=${index + 1}`,
      ]),
    ]),
  ),
  build: "b=plan",
  apply: "b=built",
  close: "b=draft",
  review: "b=review",
  keepDraft: "b=draft",
  publish: "b=pub",
  reset: "b=idle",
  // The permissions demo goes from the staff list and back to it.
  ...Object.fromEntries(
    ["list", ...ACCESS_STAGES].map((stage) => [`access-${stage}`, `a=${stage}`]),
  ),
};

/** How the app answers a finger on what isn't a plain button. */
const PHONE_KINDS = [
  [/^open(Trade|Claim|MyTrade|MyClaim|Receipt-)/, "row"],
  [/^closePast-/, "icon"],
  [/^close(Card|Mine|Receipt-)/, "backdrop"],
];

/** Names for the buttons whose own words don't say what they do. */
const LABELS = {
  openTrade: "Open Chloe Park's request",
  openMyTrade: "Open Chloe Park's request",
  openMyClaim: "Open the Evening Shift",
  openClaim: "Open Ava Nguyen's request",
  closeCard: "Close request",
  closeMine: "Close request",
  ...Object.fromEntries(
    Object.keys(RECEIPTS).flatMap((phone) => [
      [`closePast-${phone}`, "Back to Requests"],
      [`closeReceipt-${phone}`, "Close request"],
    ]),
  ),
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

/**
 * A picture shows one screen, with no scroll bars: what runs past it is cut
 * off. A web screen keeps `hidden`, which its sticky headers are held by; a
 * phone's own frame cuts it, so its cards keep their whole shadows.
 */
function holdStill(node, cutOff) {
  if (["overflow-x", "overflow-y"].some((axis) => /auto|scroll/.test(node.style?.[axis] ?? ""))) {
    node.style["overflow-x"] = cutOff;
    node.style["overflow-y"] = cutOff;
  }
  childrenOf(node).forEach((child) => holdStill(child, cutOff));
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
        // No stronger than the light rule, so landing.css can still change a pressed button.
        return `${light}:where(.dark) ${selector}{${rule.property}:${rule.dark}}`;
      })
      .join("\n");
  }
}

/** What an element is by itself, or for text and drawings, everything it is. */
function shellOf(node) {
  const { box: _box, at: _at, children, ...own } = node;
  const isWhole = node.text != null || node.fragment || node.tag === "svg";
  return JSON.stringify(isWhole ? { ...own, children } : own, (key, value) =>
    key === "box" || key === "at" ? undefined : value,
  );
}

/**
 * Lays the frames of one screen over each other: what they share is drawn once,
 * and what differs says which frames it is in. `frames` is `[number, node]`.
 */
function mergeFrames(frames) {
  const shells = new Map();
  for (const [number, node] of frames) {
    const shell = shellOf(node);
    if (!shells.has(shell)) shells.set(shell, []);
    shells.get(shell).push([number, node]);
  }
  const merged = [...shells.values()].map((alike) => {
    const [, first] = alike[0];
    if (!first.children || first.tag === "svg") return { alike, node: first };
    const longest = Math.max(...alike.map(([, node]) => node.children.length));
    const children = Array.from({ length: longest }, (_, index) => {
      const present = alike.filter(([, node]) => node.children[index]);
      const child = mergeFrames(present.map(([number, node]) => [number, node.children[index]]));
      return present.length === alike.length ? child : inFrames(present, child);
    });
    return { alike, node: { ...first, children } };
  });
  if (merged.length === 1) return merged[0].node;
  return { fragment: merged.map(({ alike, node }) => inFrames(alike, node)) };
}

const inFrames = (frames, node) => ({ frames: frames.map(([number]) => number).join(" "), node });

/** Whether the dark node can be drawn on the light node's element. */
function sameShape(light, dark) {
  if (light.text != null || dark.text != null) return light.text === dark.text;
  if (light.html || dark.html) return light.html === dark.html;
  if (light.frames || dark.frames) {
    return light.frames === dark.frames && sameShape(light.node, dark.node);
  }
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
  #drawings = 0;
  #idPrefix = "";

  picture(light, dark) {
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
    if (light.frames) {
      const drawn = themeClass
        ? this.#only(light.node, themeClass)
        : this.#pair(light.node, dark.node);
      return [`<span data-frames="${light.frames}" hidden>`, ...drawn, "</span>"];
    }
    if (light.fragment) {
      return light.fragment.flatMap((child, index) => this.#pair(child, dark.fragment[index]));
    }
    if (light.tag === "br") return ["<br>"];

    const isSvg = !["span", "button"].includes(light.tag);
    // Every drawing gets ids of its own: one shared with a hidden drawing draws nothing.
    if (light.tag === "svg" && JSON.stringify(light).includes('"id":')) {
      this.#idPrefix = `l${(this.#drawings++).toString(36)}`;
    }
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
      { rules, names: namesOf(light, themeClass) },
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
    const press = PRESSES[node.action];
    if (!press) throw new Error(`No press is defined for ${node.action}`);
    const label = LABELS[node.action] ? ` aria-label="${LABELS[node.action]}"` : "";
    return `${markup} type="button" data-do="${press}"${label}`;
  }
}

const when = (condition, markup, shown) => [
  `<span data-if="${escapeAttribute(condition)}"${shown ? "" : " hidden"}>`,
  ...markup,
  "</span>",
];

/** The classes landing.css styles by hand: what can be pressed, and what moves. */
function namesOf(node, themeClass) {
  const names = [];
  if (node.action) names.push("landing-key");
  const kind = node.kind ?? PHONE_KINDS.find(([action]) => action.test(node.action))?.[1];
  if (kind) names.push(`landing-key-${kind}`);
  if (node.motion) names.push(`landing-${node.motion}`);
  if (themeClass) names.push(themeClass);
  return names;
}

function serialize(markup) {
  return markup
    .map((part) => {
      if (typeof part === "string") return part;
      const classes = part.rules.map((rule) => rule.name);
      classes.push(...part.names);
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

function buildPictures(read, builderFrames) {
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

  const loadWindow = (name) => {
    const captures = load(name);
    for (const { tree } of captures) holdStill(tree, "hidden");
    return captures;
  };
  const addWindow = (name) => {
    const [light, dark] = loadWindow(name);
    pictures[name] = markup.picture(cropped(light), cropped(dark));
    sizes[name] = [light.width, light.height];
  };
  const loadPhone = (name) => {
    const captures = load(name);
    for (const { tree } of captures) holdStill(tree, "visible");
    return captures;
  };
  const card = (name) => {
    const [light, dark] = loadPhone(name);
    return markup.picture(light.tree, dark.tree);
  };

  for (const name of ["hero", "day", "hours", "log"]) {
    addWindow(name);
    addWindow(`${name}-m`);
  }
  const [idle, idleDark] = loadWindow("build-idle");
  pictures.build = markup.picture(cropped(idle), cropped(idleDark));
  sizes.build = [idle.width, idle.height];
  // A phone's picture never plays: it is the schedule Auto-build ends with.
  const [ending, endingDark] = loadWindow("build-m-pub");
  pictures["build-m"] = markup.picture(cropped(ending), cropped(endingDark));
  sizes["build-m"] = [ending.width, ending.height];
  /** Every frame a demo steps through, as one picture. */
  const staged = (names) => {
    const stages = names.map(loadWindow);
    const [light, dark] = [0, 1].map((theme) =>
      cropped({
        ...stages[0][theme],
        tree: mergeFrames(stages.map((themes, number) => [number, themes[theme].tree])),
      }),
    );
    return markup.picture(light, dark);
  };
  pictures.builderStages = staged(builderFrames.map((frame) => `build-${frame}`));

  // A phone's picture is the permissions as the demo leaves them.
  for (const [name, source] of [
    ["perm", "perm-list"],
    ["perm-m", "perm-m-edit-2"],
  ]) {
    const [light, dark] = loadWindow(source);
    pictures[name] = markup.picture(cropped(light), cropped(dark));
    sizes[name] = [light.width, light.height];
  }
  pictures.accessStages = staged(ACCESS_STAGES.map((stage) => `perm-${stage}`));

  pictures.home = card("home");
  pictures.chg = card("changes");

  // A picture's name ends in the state it shows; the demo's first state sets nothing.
  const pagesOf = (names, keys) =>
    names.flatMap((name) => {
      const state = name.split("-").slice(-keys.length);
      const parts = keys.map((key, index) => {
        const isFirst = ["asked", "open"].includes(state[index]);
        return `${key}=${isFirst ? "" : state[index]}`;
      });
      const isShown = parts.every((part) => part.endsWith("="));
      return when(parts.join("&"), card(name), isShown);
    });
  const requestsPhone = (name, held) => {
    const [light, dark] = loadPhone(name);
    for (const { tree } of [light, dark]) replaceCards(tree, held);
    return markup.picture(light.tree, dark.tree);
  };
  /** A phone on Requests, and the same phone on Past requests. */
  const withPast = (phone, requests) => {
    const receipts = Array.from({ length: RECEIPTS[phone] }, (_, index) => index + 1);
    const past = requestsPhone(`${phone}-past`, {
      [`${phone}-past-receipt`]: receipts.flatMap((index) =>
        when(`${phone}Receipt=${index}`, card(`${phone}-receipt-${index}`), false),
      ),
    });
    return [...when(`${phone}Past=`, requests, true), ...when(`${phone}Past=y`, past, false)];
  };
  pictures.staff = withPast(
    "staff",
    requestsPhone("staff", {
      "staff-page": pagesOf(STAFF_PAGES, ["trade", "claim"]),
      "staff-card": [
        ...when("mine=trade&trade=", card("card-mine-trade"), false),
        ...when("mine=trade&trade=waiting", card("card-mine-traded"), false),
        ...when("mine=claim&claim=", card("card-mine-claim"), false),
        ...when("mine=claim&claim=waiting", card("card-mine-claimed"), false),
      ],
    }),
  );
  pictures.mgr = withPast(
    "manager",
    requestsPhone("manager", {
      "manager-page": pagesOf(MANAGER_PAGES, ["trade", "claim"]),
      "manager-card": [
        ...when("card=trade", card("card-trade"), false),
        ...when("card=claim", card("card-claim"), false),
      ],
    }),
  );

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
  for (let width = 1320; width >= 760; width -= 40) {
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
  for (const name of ["day", "hours", "log", "build", "perm"]) {
    size(name, name, (width) => `calc(var(--landing-fit)/${width})`);
  }
  for (const name of ["hero-m", "day-m", "hours-m", "log-m", "build-m", "perm-m"]) {
    size(name, name, (width) => `calc(var(--landing-narrow-fit)/${width})`);
  }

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
    `@media(max-width:760px){${compare("--landing-narrow-fit", "hero-m", 752)}.landing-sheet{grid-template-rows:${sheetRows(rows.narrow, [0.2, 0.1, 0.32, 0.22, 0.16])}}}`,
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
  const planning = fs
    .readdirSync(path.join(capturesDirectory, "light"))
    .flatMap((file) => /^build-(plan-\d+)\.json$/.exec(file)?.[1] ?? [])
    .sort();
  const frames = [...planning, ...BUILDER_STAGES];
  const built = buildPictures(read, frames);

  const { builderStages, accessStages, ...page } = built.pictures;
  const write = (file, content) =>
    fs.writeFileSync(path.join(outputDirectory, file), `${content}\n`);
  write("captures.css", `${sizingCss(built)}\n${built.css}`);
  write("pictures.json", JSON.stringify(page, null, 2));
  write("builder-stages.json", JSON.stringify({ frames, html: builderStages }, null, 2));
  write(
    "access-stages.json",
    JSON.stringify({ frames: ACCESS_STAGES, html: accessStages }, null, 2),
  );
}
