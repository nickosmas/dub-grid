// Runs in the page, so it can use nothing from this module.
/**
 * Reads what is painted inside `[x, y, width, height]` as absolutely placed
 * pieces, back to front. A piece belongs to the nearest `data-piece` above it.
 */
export function flatten([X, Y, W, H], rootSelector) {
  const pieces = [];
  const SKIP = "nextjs-portal,[data-sonner-toaster]";
  const round = (value) => Math.round(value * 100) / 100;
  const isNone = (value) =>
    !value || ["none", "normal", "rgba(0, 0, 0, 0)", "transparent", "0px"].includes(value);
  const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const meet = (a, b) => ({
    l: Math.max(a.l, b.l),
    t: Math.max(a.t, b.t),
    r: Math.min(a.r, b.r),
    b: Math.min(a.b, b.b),
  });

  function boxStyle(style) {
    const css = [];
    if (!isNone(style.backgroundColor)) css.push(`background-color:${style.backgroundColor}`);
    if (!isNone(style.backgroundImage)) {
      css.push(`background-image:${style.backgroundImage}`);
      if (style.backgroundSize !== "auto") css.push(`background-size:${style.backgroundSize}`);
      if (style.backgroundRepeat !== "repeat") {
        css.push(`background-repeat:${style.backgroundRepeat}`);
      }
      if (style.backgroundPosition !== "0% 0%") {
        css.push(`background-position:${style.backgroundPosition}`);
      }
    }
    for (const side of ["Top", "Right", "Bottom", "Left"]) {
      const [width, color, line] = ["Width", "Color", "Style"].map(
        (part) => style[`border${side}${part}`],
      );
      if (width !== "0px" && line !== "none") {
        css.push(`border-${side.toLowerCase()}:${width} ${line} ${color}`);
      }
    }
    if (!isNone(style.boxShadow)) css.push(`box-shadow:${style.boxShadow}`);
    if (style.outlineStyle !== "none" && style.outlineWidth !== "0px") {
      css.push(`outline:${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`);
      css.push(`outline-offset:${style.outlineOffset}`);
    }
    if (css.length && style.borderRadius !== "0px") {
      css.push(`border-radius:${style.borderRadius}`);
    }
    return css;
  }

  function put(z, element, box, clip, css, body = "") {
    const insets = [clip.t - box.t, box.r - clip.r, box.b - clip.b, clip.l - box.l];
    if (insets.some((inset) => inset > 0.5)) {
      css = [
        ...css,
        `clip-path:inset(${insets.map((i) => `${round(Math.max(0, i))}px`).join(" ")})`,
      ];
    }
    pieces.push({
      z,
      order: pieces.length,
      group: element.closest("[data-piece]")?.dataset.piece ?? "",
      x: round(box.l - X),
      y: round(box.t - Y),
      w: round(box.r - box.l),
      h: round(box.b - box.t),
      css: css.join(";"),
      body,
    });
  }

  function drawing(svg) {
    const copy = svg.cloneNode(true);
    const own = getComputedStyle(svg).color;
    const paint = (color) => (color === own ? "currentColor" : color);
    const from = [svg, ...svg.querySelectorAll("*")];
    [copy, ...copy.querySelectorAll("*")].forEach((node, index) => {
      const style = getComputedStyle(from[index]);
      for (const name of ["class", "style", "data-slot"]) node.removeAttribute(name);
      if (!index || node.tagName === "g") return;
      if (style.fill !== "rgb(0, 0, 0)" || from[index].getAttribute("fill")) {
        node.setAttribute("fill", paint(style.fill));
      }
      if (isNone(style.stroke)) return;
      node.setAttribute("stroke", paint(style.stroke));
      node.setAttribute("stroke-width", style.strokeWidth);
      node.setAttribute("stroke-linecap", style.strokeLinecap);
      node.setAttribute("stroke-linejoin", style.strokeLinejoin);
    });
    copy.setAttribute("width", "100%");
    copy.setAttribute("height", "100%");
    copy.setAttribute("aria-hidden", "true");
    return copy.outerHTML;
  }

  function linesOf(textNode) {
    const range = document.createRange();
    const lines = [];
    for (let index = 0; index < textNode.data.length; index++) {
      range.setStart(textNode, index);
      range.setEnd(textNode, index + 1);
      const [box] = range.getClientRects();
      if (!box) continue;
      const last = lines.at(-1);
      if (last && Math.abs(last.t - box.top) < 2) {
        last.text += textNode.data[index];
        last.r = box.right;
      } else {
        lines.push({
          text: textNode.data[index],
          l: box.left,
          t: box.top,
          r: box.right,
          b: box.bottom,
        });
      }
    }
    return lines.filter((line) => line.text.trim());
  }

  const capitalized = (text) =>
    text.replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toUpperCase());

  /** A line through or under words is drawn by what holds them, not by the words' own style. */
  function lineOn(style, held) {
    const isApart =
      ["absolute", "fixed"].includes(style.position) || style.display.startsWith("inline-");
    if (!isNone(style.textDecorationLine)) return style.textDecorationLine;
    return isApart ? "none" : held;
  }

  function putText(z, element, style, line, clip, fade, drawn = "none") {
    const seen = meet(clip, line);
    if (seen.r <= seen.l || seen.b <= seen.t) return;
    const isCut = line.r > clip.r + 1;
    const css = [
      `font:${style.fontWeight} ${style.fontSize}/${round(line.b - line.t)}px var(--font-sans)`,
      `color:${style.color}`,
      ...(isNone(style.letterSpacing) ? [] : [`letter-spacing:${style.letterSpacing}`]),
      ...(style.fontVariantNumeric === "normal" ? [] : ["font-variant-numeric:tabular-nums"]),
      ...(isNone(drawn) ? [] : [`text-decoration:${drawn}`]),
      ...(isCut && style.textOverflow === "ellipsis"
        ? // Sideways only, or a short line would lose the tail of a "g".
          ["min-width:0", "overflow-x:clip", "text-overflow:ellipsis"]
        : []),
      ...fade,
    ];
    const text =
      { uppercase: line.text.toUpperCase(), capitalize: capitalized(line.text) }[
        style.textTransform
      ] ?? line.text;
    put(z, element, { ...line, r: isCut ? clip.r : line.r + 2 }, clip, css, escape(text));
  }

  function putPseudo(z, element, style, box, clip, fade) {
    for (const name of ["::before", "::after"]) {
      const pseudo = getComputedStyle(element, name);
      const isDrawn = !isNone(pseudo.content) && pseudo.display !== "none";
      const css = boxStyle(pseudo);
      if (!isDrawn || pseudo.position !== "absolute" || !css.length) continue;
      if (!isNone(pseudo.clipPath)) css.push(`clip-path:${pseudo.clipPath}`);
      if (!isNone(pseudo.transform)) css.push(`transform:${pseudo.transform}`);
      const l = box.l + parseFloat(style.borderLeftWidth) + (parseFloat(pseudo.left) || 0);
      const t = box.t + parseFloat(style.borderTopWidth) + (parseFloat(pseudo.top) || 0);
      const r = l + (parseFloat(pseudo.width) || 0);
      const b = t + (parseFloat(pseudo.height) || 0);
      put(z, element, { l, t, r, b }, clip, [...css, ...fade]);
    }
  }

  /** What a field shows is not in the page's own nodes. */
  function putField(z, element, style, box, clip, fade) {
    if (element.type === "color") {
      // Chrome shows the color itself, inside the field's own edge.
      const inset = { l: box.l + 5, t: box.t + 5, r: box.r - 5, b: box.b - 5 };
      put(z, element, inset, clip, [`background-color:${element.value}`, ...fade]);
      return;
    }
    if (element.type === "checkbox" || element.type === "radio") {
      if (style.appearance === "none") return;
      // Painted by the browser, so it is drawn here the way Chrome does.
      const isDark = style.colorScheme.includes("dark");
      const [line, fill] = isDark ? ["#858585", "#3b3b3b"] : ["#767676", "var(--dg-color-surface)"];
      const own = isDark ? "#99c8ff" : "#0075ff";
      const accent = style.accentColor === "auto" ? own : style.accentColor;
      if (element.type === "radio") {
        const ring = element.checked
          ? `radial-gradient(circle closest-side,${accent} 55%,${fill} 60% 82%,${accent} 88%)`
          : `radial-gradient(circle closest-side,${fill} 82%,${line} 88%)`;
        put(z, element, box, clip, [`background-image:${ring}`, "border-radius:50%", ...fade]);
        return;
      }
      const paint = element.checked
        ? [`background-color:${accent}`]
        : [`background-color:${fill}`, `border:1px solid ${line}`];
      const tick = `<svg viewBox="0 0 16 16" width="100%" height="100%" fill="none" stroke="${isDark ? "#1c1c1c" : "#fff"}" stroke-width="2"><path d="M3.5 8.5l3 3 6-7"/></svg>`;
      const mark = element.checked ? tick : "";
      put(z, element, box, clip, [...paint, "border-radius:2.5px", ...fade], mark);
      return;
    }
    const text = element.value || element.placeholder;
    if (!text) return;
    const font = element.value ? style : getComputedStyle(element, "::placeholder");
    const edge = (side) =>
      parseFloat(style[`border${side}Width`]) + parseFloat(style[`padding${side}`]);
    const context = document.createElement("canvas").getContext("2d");
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const l = box.l + edge("Left");
    // A long field starts at its top; a one-line field is centered.
    const isLong = element.tagName === "TEXTAREA";
    const top = isLong ? box.t + edge("Top") : box.t;
    const bottom = isLong
      ? Math.min(box.b, top + (parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5))
      : box.b;
    const line = { text, l, r: l + context.measureText(text).width, t: top, b: bottom };
    const inner = meet(clip, { ...box, l, r: box.r - edge("Right") });
    const paint = {
      fontWeight: style.fontWeight,
      fontSize: style.fontSize,
      color: font.color,
      letterSpacing: style.letterSpacing,
      fontVariantNumeric: style.fontVariantNumeric,
      textOverflow: "ellipsis",
      textTransform: "none",
    };
    putText(z, element, paint, line, inner, fade);
  }

  function walk(element, clip, opacity, z, held = "none") {
    if (element.matches(SKIP)) return;
    const style = getComputedStyle(element);
    if (style.display === "none") return;
    opacity *= Number(style.opacity);
    if (opacity < 0.02) return;
    const drawn = lineOn(style, held);
    // A positioned element is painted over the plain ones beside it, before or after.
    if (style.position !== "static") z = [...z, Number(style.zIndex) || 0];
    const bounds = element.getBoundingClientRect();
    const box = { l: bounds.left, t: bounds.top, r: bounds.right, b: bounds.bottom };
    const seen = meet(clip, box);
    const isSeen = seen.r - seen.l > 0.2 && seen.b - seen.t > 0.2;
    const isVisible = style.visibility === "visible";
    const fade = opacity < 0.99 ? [`opacity:${round(opacity)}`] : [];
    if (element.tagName === "svg") {
      if (isVisible && isSeen) {
        put(z, element, box, clip, [`color:${style.color}`, ...fade], drawing(element));
      }
      return;
    }
    if (isVisible && isSeen) {
      const css = boxStyle(style);
      // Words marked across two lines are two boxes, not one around both lines.
      const lines = style.display === "inline" ? [...element.getClientRects()] : [];
      const boxes =
        lines.length > 1
          ? lines.map(({ left, top, right, bottom }) => ({ l: left, t: top, r: right, b: bottom }))
          : [box];
      if (css.length) for (const each of boxes) put(z, element, each, clip, [...css, ...fade]);
      putPseudo(z, element, style, box, clip, fade);
      if (element.matches("input,textarea")) putField(z, element, style, box, clip, fade);
    }
    const isClipping = style.overflowX !== "visible" || style.overflowY !== "visible";
    const inner = isClipping ? seen : clip;
    if (inner.r <= inner.l || inner.b <= inner.t) return;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) walk(node, inner, opacity, z, drawn);
      else if (node.nodeType === Node.TEXT_NODE && node.data.trim() && isVisible) {
        for (const line of linesOf(node)) putText(z, element, style, line, inner, fade, drawn);
      }
    }
  }

  const PLAIN = -0.5;
  const layered = (a, b) => {
    for (let index = 0; index < Math.max(a.z.length, b.z.length); index++) {
      const difference = (a.z[index] ?? PLAIN) - (b.z[index] ?? PLAIN);
      if (difference) return difference;
    }
    return a.order - b.order;
  };
  walk(document.querySelector(rootSelector), { l: X, t: Y, r: X + W, b: Y + H }, 1, []);
  return pieces.sort(layered).map(({ z: _z, order: _order, ...piece }) => piece);
}
