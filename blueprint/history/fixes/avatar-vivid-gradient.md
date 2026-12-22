# Vivid avatars: a gradient, white initials, no edge

**Type:** Fix
**Status:** complete

## The problem

Avatars were flat B2 pastels with a 1px edge and medium dark initials. The
owner wanted them as refined as a reference image (a messaging app's contact
list): a bright gradient, lighter at the top, bold white initials and no edge.
Design: "Refined avatars" canvas
(https://claude.ai/artifact/FmQYwv8L3zT5NKDvL5BeAD). The owner chose Vivid
over Deep and Pastel (owner, 2026-12-20), knowing white initials fall below
AA on the lightest fills (1.6:1 at the lowest). This replaces palette B2
(2026-12-03).

## The fix

- `@dubgrid/design-tokens`: each of the 24 slots is a top and bottom color.
  The 22 colored slots sit evenly around the hue wheel, neighbors alternating
  lighter and deeper; stone and slate stay muted. Stored `avatar_color`
  indexes keep their family. `AvatarTone` gives `background` (the CSS
  gradient), `gradientTop`, `gradientBottom`, a solid midpoint
  `backgroundColor` and white `textColor`; `borderColor` goes. The theme no
  longer changes the color.
- After seeing it on a phone the owner asked for the colors "a tad darker"
  for better visibility against white (2026-12-20): both stops lost about
  0.04 OKLCH lightness, hues unchanged.
- The owner then asked for more difference between the colors, using every
  color family (2026-12-20), and chose **Distinct** on the canvas: 24 colors
  picked to sit as far apart as color allows, in light, medium and deep
  shades, each slot taking the one nearest its Vivid color. The smallest gap
  between two faces grows from 0.042 to 0.099 OKLab; the lowest initials
  contrast from 1.8:1 to 2.1:1.
- Initials are semibold at 40% of the diameter (`getAvatarTypography`,
  `mobileAvatarText` on Inter SemiBold).
- Web: every avatar paints `tone.background` with no border.
- Mobile: `AvatarFill` draws the gradient circle in SVG, first inside each
  avatar view; `AvatarStack` uses it, cut where the next face sits on glass.
  `ProfileHero` takes `avatarTone` in place of style overrides.
- Tests: every slot is a top-light gradient under white initials, the same in
  both themes, and mid colors stay at least 0.04 OKLab apart.

Must not break: stored colors (no reorder), the stack's ring and glass cut,
the pending-invite avatar's outline in People, and the Day timeline's empty
open-shift circle.
