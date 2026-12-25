import { INHERITED } from "./shared.mjs";

const OWN =
  "display position top right bottom left z-index box-sizing width height margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius corner-shape background-color background-image background-size background-position background-repeat background-clip background-origin background-attachment overflow-x overflow-y flex-direction flex-wrap align-items align-content align-self justify-content justify-items justify-self row-gap column-gap grid-template-columns grid-template-rows grid-column-start grid-column-end grid-row-start grid-row-end grid-auto-flow opacity transform transform-origin translate scale rotate box-shadow outline-width outline-style outline-color outline-offset filter backdrop-filter clip-path mask-image mask-size mask-position mask-repeat vertical-align text-overflow text-decoration-line text-decoration-color text-decoration-style text-decoration-thickness table-layout -webkit-line-clamp -webkit-box-orient -webkit-text-fill-color order mix-blend-mode".split(
    " ",
  );
const PAINT =
  "color fill stroke stroke-width stroke-linecap stroke-linejoin fill-rule opacity stroke-dasharray stroke-dashoffset".split(
    " ",
  );

/**
 * Reads what `selector` draws as a plain tree of elements and the styles they
 * computed to. `top` and `bottom` crop it, measured from the element's top.
 */
export function snapshot(page, selector, { top, bottom } = {}) {
  return page.evaluate(readTree, {
    selector,
    top: top ?? null,
    bottom: bottom ?? null,
    own: OWN,
    // Recorded for svg elements separately, below.
    inherited: INHERITED.filter((property) => property !== "stroke-dashoffset"),
    paint: PAINT,
  });
}

// Runs in the page, so it can use nothing from this module.
function readTree({ selector, top, bottom, own, inherited, paint }) {
  const SVG = "http://www.w3.org/2000/svg";
  const SIDES = ["top", "right", "bottom", "left"];
  const LAYOUT_ONLY =
    "flex-direction flex-wrap align-items align-content justify-content justify-items row-gap column-gap grid-template-columns grid-template-rows grid-auto-flow".split(
      " ",
    );
  const BACKGROUND_ONLY = ["size", "position", "repeat", "origin", "attachment"];
  const drop = (style, properties) => properties.forEach((property) => delete style[property]);
  const dropAll = (style, prefix) =>
    drop(
      style,
      Object.keys(style).filter((property) => property.startsWith(prefix)),
    );

  const root = document.querySelector(selector);
  const rootBox = root.getBoundingClientRect();
  const crop = {
    left: rootBox.left,
    right: rootBox.right,
    top: rootBox.top + (top ?? -1e9),
    bottom: rootBox.top + (bottom ?? 1e9),
  };

  // A blank document gives the browser's own values, which need no recording.
  const blank = document.createElement("iframe");
  blank.style.cssText = "position:fixed;left:-9999px";
  document.body.append(blank);
  const bareSpan = blank.contentDocument.createElement("span");
  blank.contentDocument.body.append(bareSpan);
  const bareStyle = blank.contentWindow.getComputedStyle(bareSpan);
  const defaults = Object.fromEntries(own.map((name) => [name, bareStyle.getPropertyValue(name)]));

  const fontFamily = (value) => {
    if (/DM_?\s?Sans/i.test(value)) return "'DM Sans',Arial,sans-serif";
    return /mono/i.test(value.split(",")[0]) ? "'DM Mono',monospace" : "Inter,Arial,sans-serif";
  };

  function styleOf(computed, parent, isRoot) {
    const style = {};
    for (const property of own) {
      const value = computed.getPropertyValue(property);
      if (value !== defaults[property]) style[property] = value;
    }
    for (const property of inherited) {
      const value = computed.getPropertyValue(property);
      if (isRoot || value !== parent.getPropertyValue(property)) {
        style[property] = property === "font-family" ? fontFamily(value) : value;
      }
    }
    for (const side of SIDES) {
      const width = computed.getPropertyValue(`border-${side}-width`);
      if (width === "0px" || computed.getPropertyValue(`border-${side}-style`) === "none") {
        drop(style, [`border-${side}-width`, `border-${side}-style`, `border-${side}-color`]);
      }
    }
    if (computed.outlineStyle === "none") dropAll(style, "outline");
    if (!style["background-image"]) {
      drop(
        style,
        BACKGROUND_ONLY.map((name) => `background-${name}`),
      );
    }
    if ([computed.transform, computed.scale, computed.rotate].every((value) => value === "none")) {
      delete style["transform-origin"];
    }
    if (computed.textDecorationLine === "none") dropAll(style, "text-decoration");
    if (computed.webkitTextFillColor === computed.color) delete style["-webkit-text-fill-color"];

    if (computed.position === "static") drop(style, [...SIDES, "z-index"]);
    if (computed.position === "sticky") {
      style.position = "relative";
      drop(style, SIDES);
    }
    if (computed.position === "absolute" || computed.position === "fixed") {
      style.position = "absolute";
      if (style.left) delete style.right;
      if (style.top) delete style.bottom;
    }
    if (computed.display === "inline") {
      drop(style, ["width", "height"]);
    } else {
      style.width = computed.width;
      style.height = computed.height;
      style["box-sizing"] = computed.boxSizing;
    }
    if (!/flex|grid/.test(computed.display)) drop(style, LAYOUT_ONLY);

    // The mobile app names a font per weight (Inter_600SemiBold); the page has one.
    const weightIn = (font) => /Inter_(\d+)/.exec(font)?.[1];
    const weight = weightIn(computed.fontFamily);
    if (weight) {
      if (isRoot || weightIn(parent.fontFamily) !== weight) style["font-weight"] = weight;
      else delete style["font-weight"];
    }
    return style;
  }

  const childrenOf = (element, computed) =>
    [...element.childNodes].map((child) => read(child, computed, false)).filter(Boolean);

  function readSvg(element, computed, parent) {
    const isOutermost = element.tagName === "svg";
    const attributes = {};
    for (const { name, value } of element.attributes) {
      if (!/^(class|style|data-|aria-|role|focusable|xmlns)/.test(name)) attributes[name] = value;
    }
    const style = {};
    for (const property of paint) {
      const value = computed.getPropertyValue(property);
      const differs =
        property === "opacity" ? value !== "1" : value !== parent.getPropertyValue(property);
      if (differs || (isOutermost && property === "color")) style[property] = value;
      delete attributes[property];
    }
    if (isOutermost) {
      Object.assign(style, styleOf(computed, parent, false));
      delete style.overflow;
      Object.assign(style, { width: computed.width, height: computed.height, flex: "none" });
      attributes["aria-hidden"] = "true";
    } else if (computed.transform !== "none" && element.style.transform) {
      style.transform = computed.transform;
    }
    const node = { tag: element.tagName, attributes, children: childrenOf(element, computed) };
    if (isOutermost || Object.keys(style).length) node.style = style;
    return node;
  }

  /** Tables become blocks and rows of the size they had, since only spans are written. */
  function untable(style, computed, box) {
    const { display } = computed;
    if (!/^table/.test(display)) return;
    // Rows and row groups draw no borders unless the table collapses them.
    if (/row/.test(display) && computed.borderCollapse === "separate") {
      const edges = SIDES.flatMap((side) =>
        ["width", "style", "color"].map((part) => `border-${side}-${part}`),
      );
      drop(style, edges);
    }
    if (display === "table-cell") {
      const centered = computed.verticalAlign === "middle";
      Object.assign(style, {
        display: "flex",
        "flex-direction": "column",
        "justify-content": centered ? "center" : "flex-start",
        "box-sizing": "border-box",
      });
    } else if (display === "table-row") {
      style.display = "flex";
    } else if (display === "table" || /^table-(header|row|footer)-group$/.test(display)) {
      style.display = "block";
    }
    style.width = `${box.width}px`;
    style.height = `${box.height}px`;
    delete style["vertical-align"];
  }

  /** The middle of each line of text the element draws. */
  function textLines(element) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const middles = [];
    for (const box of range.getClientRects()) {
      const middle = (box.top + box.bottom) / 2;
      if (box.width > 0 && !middles.some((line) => Math.abs(line - middle) < 8)) {
        middles.push(middle);
      }
    }
    return middles.length;
  }

  /** Splits wrapped text where the browser broke it, so it can't wrap anywhere else. */
  function brokenLines(textNode) {
    const value = textNode.nodeValue;
    const range = document.createRange();
    const lines = [];
    let start = 0;
    let lastTop = null;
    for (let index = 0; index < value.length; index++) {
      range.setStart(textNode, index);
      range.setEnd(textNode, index + 1);
      const box = range.getBoundingClientRect();
      if (!box.width || /\s/.test(value[index])) continue;
      if (lastTop != null && box.top - lastTop > 6) {
        lines.push(value.slice(start, index).trimEnd());
        start = index;
      }
      lastTop = box.top;
    }
    lines.push(value.slice(start));
    return lines.flatMap((text, index) => (index ? [{ tag: "br" }, { text }] : [{ text }]));
  }

  function fieldText(element, computed, style) {
    const value = element.value || element.placeholder;
    if (!element.value && value) style.color = getComputedStyle(element, "::placeholder").color;
    const border = parseFloat(computed.borderTopWidth) * 2;
    const padding = parseFloat(computed.paddingTop) * 2;
    style["line-height"] = `${parseFloat(computed.height) - border - padding}px`;
    const isToggle = ["checkbox", "radio", "range"].includes(element.type);
    return value && !isToggle ? [{ text: value }] : [];
  }

  /** Where text is drawn, for replay.mjs to hold the picture to. */
  function placeOfText(node) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    return box.width ? [box.left - crop.left, box.top - rootBox.top] : null;
  }

  /** A browser centers what a plain button holds; a span has to be told to. */
  function centerAsButton(node, computed, result) {
    if (node.tagName !== "BUTTON" || !/^(inline-)?block$/.test(computed.display)) return;
    Object.assign(result.style, { display: "grid", "align-content": "center" });
    result.children = [{ tag: "span", style: { display: "block" }, children: result.children }];
  }

  function read(node, parent, isRoot) {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.nodeValue ? { text: node.nodeValue, at: placeOfText(node) } : null;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    if (/^(SCRIPT|STYLE|NOSCRIPT|IFRAME|LINK|META|TEMPLATE)$/i.test(node.tagName)) return null;
    const computed = getComputedStyle(node);
    if (computed.display === "none") return null;
    if (node.tagName === "BR") return { tag: "br" };
    if (computed.display === "contents") return { fragment: childrenOf(node, computed) };
    const box = node.getBoundingClientRect();
    // Text only a screen reader gets: the page describes each picture itself.
    if (computed.position === "absolute" && box.width <= 1.5 && box.height <= 1.5) return null;
    if (node.namespaceURI === SVG) return readSvg(node, computed, parent);

    const isInline = computed.display === "inline";
    const style = styleOf(computed, parent, isRoot);
    style[isInline ? "display" : "flex"] = isInline ? "inline" : "none";
    if (isRoot) {
      drop(style, [...SIDES, ...SIDES.map((side) => `margin-${side}`), "transform"]);
      style.position = "relative";
    }
    untable(style, computed, box);

    const { captureAction, captureKeepsHeight, captureLabel } = node.dataset;
    const result = { tag: captureAction ? "button" : "span", style, children: [] };
    if (node.id) result.id = node.id;
    if (captureAction) result.action = captureAction;
    if (captureKeepsHeight != null) result.keepsHeight = true;
    if (node.classList.contains("dg-row-enter")) result.isRow = true;
    if (captureAction) {
      let kind = /\bdg-btn-(primary|secondary|ghost)\b/.exec(node.className)?.[1];
      // A fill set on the button itself stays put under the pointer.
      if (kind && node.style.background) kind = "filled";
      if (node.classList.contains("dg-menu-item")) kind = "menu";
      if (node.tagName === "TR") kind = "row";
      if (kind) result.kind = kind;
      if (captureLabel) result.attributes = { "aria-label": captureLabel };
      if (node.role === "switch") {
        result.attributes = {
          role: "switch",
          "aria-checked": node.ariaChecked,
          "aria-label": node.ariaLabel,
        };
      }
    }
    // What the app moves, for the page to move too.
    if (node.classList.contains("dg-cc-cell")) result.motion = "ease";
    if (node.classList.contains("dg-cc-spinner")) result.motion = "spin";
    result.box = [box.left - crop.left, box.top - rootBox.top, box.width, box.height].map(
      (value) => Math.round(value * 10) / 10,
    );

    // A popup's wrapper is an empty line at the page's end, wherever the popup is.
    const isWrapper = !box.height && node.childElementCount > 0;
    const isOutside =
      !isWrapper &&
      (box.right < crop.left - 2 ||
        box.left > crop.right + 2 ||
        box.top > crop.bottom + 2 ||
        box.bottom < crop.top - 2);
    if (isOutside && ((!isRoot && computed.position !== "static") || !isInline)) return result;

    for (const name of ["before", "after"]) {
      const pseudo = getComputedStyle(node, `::${name}`);
      if (/^(none|normal)$/.test(pseudo.content) || pseudo.display === "none") continue;
      result[name] = { ...styleOf(pseudo, computed, false), content: pseudo.content };
    }
    if (["INPUT", "TEXTAREA"].includes(node.tagName)) {
      result.children = fieldText(node, computed, style);
      return result;
    }

    const hasText = [...node.childNodes].some(
      (child) => child.nodeType === Node.TEXT_NODE && child.nodeValue.trim(),
    );
    if (!isInline && hasText) {
      const lines = textLines(node);
      const ellipsis = computed.textOverflow === "ellipsis";
      style["white-space"] = /^pre/.test(computed.whiteSpace) ? "pre" : "nowrap";
      if (lines < 2 && ellipsis && node.scrollWidth <= node.clientWidth + 1) {
        Object.assign(style, {
          "text-overflow": "clip",
          "overflow-x": "visible",
          "overflow-y": "visible",
        });
      }
      if (lines > 1 && node.childNodes.length === 1 && !ellipsis) {
        result.children = brokenLines(node.firstChild);
        return result;
      }
      if (lines > 1) style["white-space"] = computed.whiteSpace;
    }
    if (computed.opacity === "0") {
      result.attributes = { ...result.attributes, "aria-hidden": "true" };
    }

    result.children = childrenOf(node, computed);
    centerAsButton(node, computed, result);
    if ((node.scrollLeft || node.scrollTop) && result.children.length) {
      const scrolled = {
        display: "block",
        transform: `translate(${-node.scrollLeft}px,${-node.scrollTop}px)`,
        width: `${node.scrollWidth}px`,
        height: `${node.scrollHeight}px`,
        flex: "none",
      };
      result.children = [{ tag: "span", style: scrolled, children: result.children }];
    }
    return result;
  }

  const tree = read(root, getComputedStyle(root.parentElement ?? root), true);
  blank.remove();
  return { tree, width: rootBox.width, height: rootBox.height };
}
