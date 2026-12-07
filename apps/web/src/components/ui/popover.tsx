"use client";

import * as React from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";

import { cn } from "@/lib/utils";
import { CARD_SURFACE_STYLE, pointerGap, useCardSurface } from "./card-surface";

type MaybeStateValue<State, Value> = Value | ((state: State) => Value | undefined) | undefined;

function resolveStateValue<State, Value>(
  value: MaybeStateValue<State, Value>,
  state: State,
): Value | undefined {
  return typeof value === "function"
    ? (value as (state: State) => Value | undefined)(state)
    : value;
}

function Popover<Payload = unknown>({ ...props }: PopoverPrimitive.Root.Props<Payload>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

type PopoverContentProps = PopoverPrimitive.Popup.Props &
  Pick<
    PopoverPrimitive.Positioner.Props,
    | "align"
    | "alignOffset"
    | "anchor"
    | "arrowPadding"
    | "collisionAvoidance"
    | "collisionPadding"
    | "positionMethod"
    | "side"
    | "sideOffset"
  > & {
    positionerClassName?: MaybeStateValue<PopoverPrimitive.Positioner.State, string>;
    positionerStyle?: MaybeStateValue<PopoverPrimitive.Positioner.State, React.CSSProperties>;
    /**
     * Draws the popup as a card pointing at its anchor: fill, line, shadow and
     * pointer as one outline. The card's own border, background and shadow are
     * ignored, and `sideOffset` is the gap between the anchor and the pointer's
     * tip. Set `borderRadius` in `style` for the corners.
     */
    card?: boolean;
  };

const PopoverContent = React.forwardRef<HTMLDivElement, PopoverContentProps>(
  function PopoverContent({ card = false, ...props }, ref) {
    return card ? (
      <CardPopoverContent ref={ref} {...props} />
    ) : (
      <PopoverContentBase ref={ref} {...props} />
    );
  },
);

const CardPopoverContent = React.forwardRef<HTMLDivElement, Omit<PopoverContentProps, "card">>(
  function CardPopoverContent({ children, sideOffset = 2, style, ...props }, ref) {
    const { outline, renderArrow } = useCardSurface();
    return (
      <PopoverContentBase
        ref={ref}
        sideOffset={pointerGap(sideOffset)}
        style={(state) => ({ ...resolveStateValue(style, state), ...CARD_SURFACE_STYLE })}
        {...props}
      >
        {outline}
        {children}
        <PopoverPrimitive.Arrow data-slot="popover-arrow" render={renderArrow} />
      </PopoverContentBase>
    );
  },
);

const PopoverContentBase = React.forwardRef<HTMLDivElement, Omit<PopoverContentProps, "card">>(
  function PopoverContentBase(
    {
      align = "center",
      alignOffset = 0,
      anchor,
      arrowPadding = 12,
      children,
      className,
      collisionAvoidance,
      collisionPadding = 8,
      positionMethod,
      positionerClassName,
      positionerStyle,
      side = "bottom",
      sideOffset = 0,
      ...props
    },
    ref,
  ) {
    return (
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          anchor={anchor}
          align={align}
          alignOffset={alignOffset}
          arrowPadding={arrowPadding}
          collisionAvoidance={collisionAvoidance}
          collisionPadding={collisionPadding}
          positionMethod={positionMethod}
          side={side}
          sideOffset={sideOffset}
          className={(state) => cn("isolate z-50", resolveStateValue(positionerClassName, state))}
          style={(state) => ({
            // Above Modal/ConfirmDialog's .dg-modal-overlay (10010) — a
            // popover-based dropdown (CustomSelect, etc.) must render above
            // whatever container it's opened from, including a modal.
            zIndex: 10020,
            ...resolveStateValue(positionerStyle, state),
          })}
        >
          <PopoverPrimitive.Popup
            ref={ref}
            data-slot="popover-content"
            className={(state) =>
              cn(
                "origin-(--transform-origin) data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
                resolveStateValue(className, state),
              )
            }
            {...props}
          >
            {children}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    );
  },
);

export { Popover, PopoverContent };
