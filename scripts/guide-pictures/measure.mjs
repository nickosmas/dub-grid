// Runs in the page, so it can use nothing from this module.
/**
 * Finds each target on the screen and returns its box, or null when the app no
 * longer has it. A target is found by its words, so it is followed wherever the
 * app moves it.
 */
export function measure(targets, rootSelector) {
  const root = document.querySelector(rootSelector);
  const clean = (value) => value.replace(/\s+/g, " ").trim();
  const isShown = (element) => {
    const { width, height } = element.getBoundingClientRect();
    // A closed editor is still on the page, seen through.
    return (
      width > 0 &&
      height > 0 &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    );
  };
  const boxOf = ({ left, top, right, bottom }) => ({ left, top, right, bottom });
  const union = (boxes) => ({
    left: Math.min(...boxes.map(({ left }) => left)),
    top: Math.min(...boxes.map(({ top }) => top)),
    right: Math.max(...boxes.map(({ right }) => right)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  });

  const CONTROL =
    "input,select,textarea,button,[role=combobox],[role=switch],[role=tablist],[role=radiogroup]";
  const elements = [root, ...root.querySelectorAll("*")];
  const said = (element) => {
    const own = [...element.childNodes].filter(({ nodeType }) => nodeType === Node.TEXT_NODE);
    const text = clean(own.map(({ nodeValue }) => nodeValue).join(""));
    return text || (own.length ? "" : (element.placeholder ?? ""));
  };
  /** What says exactly these words, or else what starts with them. */
  const saying = (words, nth = 0) => {
    const starting = elements.filter(
      (element) => said(element).startsWith(words) && isShown(element),
    );
    const exact = starting.filter((element) => said(element) === words);
    return (exact.length ? exact : starting)[nth];
  };
  const climb = (element, isIt) => {
    for (let each = element; each && root.contains(each); each = each.parentElement) {
      if (isIt(each)) return each;
    }
    return undefined;
  };
  const isPainted = (element) => {
    const style = getComputedStyle(element);
    const hasSide = (side) =>
      style[`border${side}Width`] !== "0px" && style[`border${side}Style`] !== "none";
    return (
      element.matches("button,a,[role=button],[role=switch],input") ||
      ["Top", "Right", "Bottom", "Left"].every(hasSide)
    );
  };

  function find(target) {
    if (Array.isArray(target)) {
      const boxes = target.map(find);
      return boxes.includes(null) ? null : union(boxes);
    }
    const { css, words, nth, as, width } = target;
    if (css) {
      const match = [...root.querySelectorAll(css)].filter(isShown)[nth ?? 0];
      return match ? boxOf(match.getBoundingClientRect()) : null;
    }
    const start = saying(words, nth);
    if (!start) return null;
    if (as === "words") {
      const range = document.createRange();
      range.selectNodeContents(start);
      return boxOf(range.getBoundingClientRect());
    }
    if (as === "beside") {
      const line = climb(start, (element) => element !== start && element.querySelector(CONTROL));
      const range = document.createRange();
      range.selectNodeContents(start);
      const control = line && [...line.querySelectorAll(CONTROL)].find(isShown);
      return control
        ? union([boxOf(range.getBoundingClientRect()), boxOf(control.getBoundingClientRect())])
        : null;
    }
    const reach = {
      box: isPainted,
      field: (element) => element !== start && element.querySelector(CONTROL),
      row: (element) => element.getBoundingClientRect().width >= width,
    }[as];
    const found = climb(start, reach);
    return found ? boxOf(found.getBoundingClientRect()) : null;
  }
  return Object.fromEntries(Object.entries(targets).map(([name, target]) => [name, find(target)]));
}
