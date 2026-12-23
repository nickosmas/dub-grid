/** The Schedule Builder's stages, in the order the landing page steps through them. */
export const BUILDER_STAGES = ["idle", "ready", "draft", "pub"];

/** Properties a child takes from its parent, so they are recorded only where they change. */
export const INHERITED =
  "list-style-type color font-family font-size font-weight font-style line-height letter-spacing text-align text-transform white-space word-break overflow-wrap font-variant-numeric font-feature-settings visibility writing-mode text-orientation text-wrap-style border-collapse border-spacing text-indent -webkit-font-smoothing fill stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset fill-rule fill-opacity stroke-opacity pointer-events".split(
    " ",
  );
