const ALIGNED = ["group", "x", "y", "w", "h", "body"];

/** React numbers its ids as screens load, so the same screen can get others each time. */
function fixIds(pieces, name) {
  const ids = [];
  return pieces.map((piece) => ({
    ...piece,
    body: piece.body.replace(/_r_[0-9a-z]+_/g, (id) => {
      if (!ids.includes(id)) ids.push(id);
      return `${name}${ids.indexOf(id)}`;
    }),
  }));
}

/**
 * Joins the two themes into one set of pieces, one class for each style with
 * the dark value beside the light one, so a preview follows the page's theme.
 * `prefix` keeps two sets of pictures apart when one page shows both.
 */
export function compose(light, dark, prefix = "p") {
  const classes = new Map();
  const classFor = (lightCss, darkCss) => {
    const key = `${lightCss}\n${darkCss}`;
    if (!classes.has(key)) classes.set(key, `dg-picture__${prefix}${classes.size}`);
    return classes.get(key);
  };
  const markup = (piece, className) =>
    `<div class="dg-picture__p ${className}" style="left:${piece.x}px;top:${piece.y}px;` +
    `width:${piece.w}px;height:${piece.h}px">${piece.body}</div>`;

  const pictures = {};
  for (const [name, { pieces: lightPieces, ...picture }] of Object.entries(light)) {
    const pieces = fixIds(lightPieces, name);
    const darkPieces = fixIds(dark[name].pieces, name);
    const groups = {};
    const add = (group, html) => {
      groups[group || "page"] = (groups[group || "page"] ?? "") + html;
    };
    const isAligned =
      pieces.length === darkPieces.length &&
      pieces.every((piece, index) => ALIGNED.every((key) => piece[key] === darkPieces[index][key]));
    if (isAligned) {
      pieces.forEach((piece, index) => {
        add(piece.group, markup(piece, classFor(piece.css, darkPieces[index].css)));
      });
    } else {
      console.log(`  ${name} is drawn once for each theme`);
      for (const piece of pieces) {
        add(piece.group, markup(piece, `${classFor(piece.css, piece.css)} dg-picture__light`));
      }
      for (const piece of darkPieces) {
        add(piece.group, markup(piece, `${classFor(piece.css, piece.css)} dg-picture__dark`));
      }
    }
    pictures[name] = { ...picture, groups };
  }

  const css = [...classes].map(([key, className]) => {
    const [lightCss, darkCss] = key.split("\n");
    const differs = lightCss !== darkCss;
    return `.${className}{${lightCss}}${differs ? `.dark .${className}{${darkCss}}` : ""}`;
  });
  return { css: css.join("\n"), pictures };
}
