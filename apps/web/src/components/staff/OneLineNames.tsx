"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { MaybeHint } from "@/components/ui/hint";

/**
 * How many leading names fit in `available`, leaving room for the count of the
 * rest. Always at least one: a first name too long by itself is cut short.
 */
export function countNamesThatFit(
  nameWidths: readonly number[],
  countWidth: number,
  available: number,
): number {
  const total = nameWidths.reduce((sum, width) => sum + width, 0);
  if (total <= available) return nameWidths.length;
  let used = 0;
  let fits = 0;
  for (const width of nameWidths) {
    used += width;
    if (used + countWidth > available) break;
    fits += 1;
  }
  return Math.max(1, fits);
}

/** Each name's width with the comma after it, and the width of the count, in this element's font. */
function measure(element: HTMLElement, names: readonly string[]) {
  const ruler = document.createElement("span");
  ruler.setAttribute("aria-hidden", "true");
  ruler.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
  const parts = names.map((name, index) => (index < names.length - 1 ? `${name}, ` : name));
  const spans = [...parts, ` +${names.length}`].map((text) => {
    const span = document.createElement("span");
    span.textContent = text;
    ruler.append(span);
    return span;
  });
  element.append(ruler);
  const widths = spans.map((span) => span.getBoundingClientRect().width);
  ruler.remove();
  return { nameWidths: widths.slice(0, -1), countWidth: widths[widths.length - 1] };
}

/**
 * A table cell's names on one line: as many whole names as fit, then how many
 * more there are. Hovering lists every name when some are hidden.
 */
export function OneLineNames({
  names,
  fullNames = names,
}: {
  names: readonly string[];
  /** What the hint says in place of `names`, where those are abbreviations. */
  fullNames?: readonly string[];
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState({ shown: names.length, isCut: false });
  const key = names.join("\n");

  useLayoutEffect(() => {
    const element = ref.current;
    const list = key ? key.split("\n") : [];
    if (!element || list.length === 0) return;
    const update = () => {
      const available = element.clientWidth;
      const { nameWidths, countWidth } = measure(element, list);
      // Nothing is laid out yet, or this is a test without layout.
      const shown =
        available > 0 ? countNamesThatFit(nameWidths, countWidth, available) : list.length;
      const isCut = available > 0 && shown === 1 && nameWidths[0] > available;
      setFit((previous) =>
        previous.shown === shown && previous.isCut === isCut ? previous : { shown, isCut },
      );
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [key]);

  const hidden = names.slice(fit.shown);
  const isShortened = hidden.length > 0 || fit.isCut || fullNames.join() !== names.join();

  return (
    <MaybeHint content={isShortened ? fullNames.join(", ") : null}>
      <span
        ref={ref}
        className="flex w-full min-w-0 text-[length:var(--dg-fs-label)] leading-normal whitespace-nowrap text-[var(--dg-color-text-primary)]"
      >
        <span className="truncate">
          {names.length > 0 ? names.slice(0, fit.shown).join(", ") : "-"}
        </span>
        {hidden.length > 0 ? (
          <>
            <span
              aria-hidden="true"
              className="dg-tabular-nums shrink-0 pl-1 text-[var(--dg-color-text-muted)]"
            >
              +{hidden.length}
            </span>
            <span className="sr-only">, {hidden.join(", ")}</span>
          </>
        ) : null}
      </span>
    </MaybeHint>
  );
}
