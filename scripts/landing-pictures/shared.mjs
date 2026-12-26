/** Auto-build's later stages, after the frames it plans in, as the page steps through them. */
export const BUILDER_STAGES = ["ready", "built", "draft", "review", "pub"];

/** Properties a child takes from its parent, so they are recorded only where they change. */
export const INHERITED =
  "list-style-type color font-family font-size font-weight font-style line-height letter-spacing text-align text-transform white-space word-break overflow-wrap font-variant-numeric font-feature-settings visibility writing-mode text-orientation text-wrap-style border-collapse border-spacing text-indent -webkit-font-smoothing fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset fill-rule fill-opacity stroke-opacity pointer-events".split(
    " ",
  );

/**
 * Linux rounds letter widths and tints the edges of letters unless told not to,
 * which draws text otherwise than a Mac does.
 */
export const BROWSER = {
  channel: "chrome",
  args: ["--font-render-hinting=none", "--disable-lcd-text"],
};
