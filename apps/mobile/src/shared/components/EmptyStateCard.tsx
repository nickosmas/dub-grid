import { useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Text } from "./Text";
import { Button } from "./Button";
import {
  EmptyScene,
  getEmptySceneHeight,
  getShownEmptySceneHeight,
} from "./empty-scene/EmptyScene";
import { getEmptySceneFit } from "./empty-scene/fit";
import { useScreenVisibleBottom } from "./ScreenVisibleBottom";
import { useWindowTop } from "../layout/useWindowTop";
import type { EmptySceneKind } from "./empty-scene/scenes";
import type { EmptySceneDay } from "./empty-scene/day-scene";
import type { EmptySceneWeek } from "./empty-scene/week-scene";
import { fillScreenAnchorStyles } from "./fill-screen-anchor";
import { useSplitLayout } from "../layout/SplitView";
import { WashInk, WashInkOff, type WashTone } from "../layout/WashInk";
import { ThemeScope, useMobileColors, useThemeMode } from "../providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileHomeGlass,
  mobileText,
  type MobileColors,
  mobileSpace,
} from "../theme/tokens";

/**
 * Empty states are centred: a scene, then the copy, then the way out.
 *
 * Each empty state has its own scene (`empty-scene/scenes.ts`), drawn on the
 * "Empty states and skeletons" canvas, so the picture says what is missing.
 * An action belongs only where the next step is on this screen (owner,
 * 2026-11-03): clearing a filter, trying again.
 *
 * `compact` renders inside a card or between other content, and draws no
 * scene: a drawing belongs only to an empty state that is the whole page or
 * panel (owner, 2026-11-30). Neither variant draws a panel of its own:
 * the card is already a bounded, lifted surface, so a box inside it reads as an
 * outline sticker rather than as structure.
 */
export function EmptyStateCard({
  scene,
  sceneWeek,
  sceneDay,
  sceneTinted = false,
  title,
  body,
  actionLabel,
  onAction,
  actionVariant = "button",
  compact = false,
  fillScreen = false,
}: {
  /** Drawn only on a page or panel's own empty state; `compact` draws none. */
  scene?: EmptySceneKind;
  /** The viewer's week, so a "this week" scene marks the right days. */
  sceneWeek?: EmptySceneWeek;
  /** The day the screen is on, so a day scene names it. */
  sceneDay?: EmptySceneDay;
  /** The drawing sits on a colored ground, such as Home's blue wash. */
  sceneTinted?: boolean;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
  /**
   * `"link"` renders the action as underlined-weight text with a trailing
   * arrow instead of a filled pill — for a card whose empty state points at a
   * fuller view of the same thing ("View full schedule") rather than asking
   * for a new action.
   */
  actionVariant?: "button" | "link";
  compact?: boolean;
  fillScreen?: boolean;
}) {
  const mobileColors = useMobileColors();
  const split = useSplitLayout() !== null;
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const compactStyles = useMemo(() => createCompactStyles(mobileColors), [mobileColors]);
  const variant = compact ? compactStyles : styles;
  // `Screen`'s `contentContainerStyle` carries `flexGrow: 1`, so `flex: 1` here
  // claims the viewport's leftover space even inside a scroll view, and the two
  // spacers place the message within it. See `fill-screen-anchor` for why not
  // dead centre.
  const isFilling = !compact && fillScreen;

  // A page's empty state always shows whole above the tab bar: with too
  // little room its drawing shrinks, and below half size it is left out.
  // One inside a card scrolls with its page, so it keeps its drawing.
  const visibleBottom = useScreenVisibleBottom();
  const fits = !compact && visibleBottom !== null;
  // The content's own top, which centring can move as the drawing changes;
  // each new layout measures it again until the two agree.
  const contentRef = useRef<View>(null);
  const [contentTop, measureContentTop] = useWindowTop(contentRef, fits);
  const [rest, setRest] = useState<number | null>(null);
  const sceneHeight = scene ? getEmptySceneHeight(scene, compact ? "card" : "page") : 0;
  const gap = compact ? CARD_CONTENT_GAP : PAGE_CONTENT_GAP;
  const fit = fits
    ? getEmptySceneFit({
        room: contentTop === null ? null : visibleBottom - contentTop,
        rest,
        sceneHeight,
        gap,
      })
    : 1;
  const onContentLayout = (event: LayoutChangeEvent) => {
    if (!fits) return;
    const shownScene =
      fit > 0 && scene ? getShownEmptySceneHeight(scene, compact ? "card" : "page", fit) + gap : 0;
    const next = event.nativeEvent.layout.height - shownScene;
    setRest((current) => (current === next ? current : next));
    measureContentTop();
  };

  const state = (
    <View style={[variant.card, isFilling ? fillScreenAnchorStyles.fill : null]}>
      {isFilling ? (
        <View
          style={split ? fillScreenAnchorStyles.spacerCentred : fillScreenAnchorStyles.spacerAbove}
        />
      ) : null}
      <View onLayout={onContentLayout} ref={contentRef} style={variant.content}>
        {scene && !compact && fit > 0 ? (
          <WashInk initial="light" piece="drawing">
            {(tone) => (
              <EmptyScene
                day={sceneDay}
                fit={fit}
                kind={scene}
                onBlue={tone === "blue"}
                tinted={sceneTinted}
                size={compact ? "card" : "page"}
                week={sceneWeek}
              />
            )}
          </WashInk>
        ) : null}
        {/* On Home's blue wash the drawing, title and body each turn white
            over the blue, by where each one sits. */}
        <View style={variant.copy}>
          <WashInk initial="light">
            {(tone) => (
              <Text
                maxFontSizeMultiplier={MAX_FONT_SCALE}
                style={[variant.title, tone && washInkStyles[tone]]}
              >
                {title}
              </Text>
            )}
          </WashInk>
          {body ? (
            <WashInk initial="light">
              {(tone) => (
                <Text
                  maxFontSizeMultiplier={MAX_FONT_SCALE}
                  style={[variant.body, tone && washInkStyles[tone]]}
                >
                  {body}
                </Text>
              )}
            </WashInk>
          ) : null}
        </View>
        {actionLabel && onAction ? (
          <View style={variant.actionRow}>
            {actionVariant === "link" ? (
              <WashInk initial="light">
                {(tone) => (
                  <WashLinkColors tone={tone}>
                    <Button
                      compact
                      icon="arrow"
                      iconPosition="trailing"
                      label={actionLabel}
                      onPress={onAction}
                      tone="link"
                    />
                  </WashLinkColors>
                )}
              </WashInk>
            ) : (
              <Button compact inline label={actionLabel} onPress={onAction} tone="secondary" />
            )}
          </View>
        ) : null}
      </View>
      {isFilling ? (
        <View
          style={split ? fillScreenAnchorStyles.spacerCentred : fillScreenAnchorStyles.spacerBelow}
        />
      ) : null}
    </View>
  );
  // A compact state sits on a card, whose ground never changes as the page
  // scrolls, so it keeps its ink on Home's wash.
  return compact ? <WashInkOff>{state}</WashInkOff> : state;
}

/** A link in the ink of the words around it: brand blue is lost on the wash. */
function WashLinkColors({ tone, children }: { tone: WashTone | null; children: ReactNode }) {
  const colors = useMobileColors();
  const { resolvedTheme } = useThemeMode();
  const onWash = useMemo(
    () => (tone ? { ...colors, brand: washInkStyles[tone].color } : colors),
    [colors, tone],
  );
  return (
    <ThemeScope colors={onWash} theme={resolvedTheme}>
      {children}
    </ThemeScope>
  );
}

const washInkStyles = StyleSheet.create({
  blue: { color: mobileHomeGlass.text },
  light: { color: mobileHomeGlass.inkOnPale },
});

/** The gap between the drawing, the copy and the action, on a page and in a card. */
const PAGE_CONTENT_GAP = 16;
const CARD_CONTENT_GAP = 12;

// Owns the page: sits on the ground itself, with no panel behind it.
const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    card: {
      // No panel. This sits inside a card, and information belongs directly on
      // that card's surface rather than in a box drawn on top of it. The
      // centring below is what keeps it deliberate now that nothing bounds it.
      paddingHorizontal: 4,
      paddingVertical: 32,
      gap: 16,
      alignItems: "center",
    },
    content: {
      gap: PAGE_CONTENT_GAP,
      alignItems: "center",
    },
    copy: {
      gap: mobileSpace.sm,
      alignItems: "center",
    },
    title: {
      ...mobileText.screenTitle,
      color: mobileColors.textPrimary,
      textAlign: "center",
    },
    body: {
      ...mobileText.body,
      color: mobileColors.textSubtle,
      textAlign: "center",
      maxWidth: 320,
    },
    actionRow: {
      alignItems: "center",
    },
  });

// Inside a card: a smaller symbol and copy than the full-page variant, and no
// panel of its own, because the card is the container.
const createCompactStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    card: {
      // No panel and no drawing: it sits among other content, so a quiet,
      // centred line says what is missing without interrupting the page.
      paddingHorizontal: 4,
      paddingVertical: mobileSpace.lg,
      gap: 12,
      alignItems: "center",
    },
    content: {
      gap: CARD_CONTENT_GAP,
      alignItems: "center",
    },
    copy: {
      gap: 4,
      alignItems: "center",
    },
    title: {
      ...mobileText.bodyStrong,
      color: mobileColors.textSecondary,
      textAlign: "center",
    },
    body: {
      ...mobileText.meta,
      color: mobileColors.textMuted,
      textAlign: "center",
      maxWidth: 260,
    },
    actionRow: {
      alignItems: "center",
    },
  });
