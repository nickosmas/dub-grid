"use client";

import { MaybeHint } from "@/components/ui/hint";
import { Copy, ClipboardPaste, Trash2, UserPlus, ArrowLeftRight, Eye } from "lucide-react";
import { Menu, MenuContent, MenuItem } from "@/components/ui/menu";
import { useCloseOnWindowResize, usePopupCornerAlign } from "@/hooks/useAnchoredPopup";

interface ShiftContextMenuProps {
  anchorEl: HTMLElement;
  hasShift: boolean;
  hasClipboard: boolean;
  canEdit: boolean;
  /** Show coverage/swap actions (employee viewing own published shift). */
  canRequest: boolean;
  /** A request already waits on this day. */
  hasActiveRequest: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onClear: () => void;
  onNeedCoverage?: () => void;
  onProposeSwap?: () => void;
  /** Opens the active request on the request board. */
  onViewRequest?: () => void;
  onClose: () => void;
}

export interface ShiftRequestMenuState {
  canRequest: boolean;
  hasActiveRequest: boolean;
}

/**
 * What the menu offers for requests on a cell: new requests on the viewer's
 * own requestable shift, and the request already on it. A double can have
 * both. An active request stays reachable after the shift starts, when
 * nothing new can be asked.
 */
export function resolveShiftRequestMenuState(input: {
  isOwnShift: boolean;
  canRequest: boolean;
  hasActiveRequest: boolean;
}): ShiftRequestMenuState {
  return {
    canRequest: input.isOwnShift && input.canRequest,
    hasActiveRequest: input.isOwnShift && input.hasActiveRequest,
  };
}

export default function ShiftContextMenu({
  anchorEl,
  hasShift,
  hasClipboard,
  canEdit,
  canRequest,
  hasActiveRequest,
  onCopy,
  onPaste,
  onClear,
  onNeedCoverage,
  onProposeSwap,
  onViewRequest,
  onClose,
}: ShiftContextMenuProps) {
  useCloseOnWindowResize(onClose);

  const { align, alignOffset, sideOffset, popupRef } = usePopupCornerAlign(anchorEl, 192);

  return (
    <Menu
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <MenuContent
        ref={popupRef}
        anchor={anchorEl}
        side="bottom"
        align={align}
        alignOffset={alignOffset}
        sideOffset={sideOffset}
        positionMethod="fixed"
        collisionPadding={8}
        collisionAvoidance={{
          side: "flip",
          align: "none",
          fallbackAxisSide: "none",
        }}
        finalFocus={() => anchorEl}
      >
        {canEdit && (
          <>
            <MaybeHint content={hasShift ? null : "Nothing to copy on this day"} side="right">
              <MenuItem
                data-tour="shift-copy"
                disabled={!hasShift}
                onClick={() => {
                  onCopy();
                }}
              >
                <Copy size={14} />
                Copy
              </MenuItem>
            </MaybeHint>
            <MaybeHint content={hasClipboard ? null : "Copy a shift first"} side="right">
              <MenuItem
                data-tour={hasClipboard ? "shift-paste" : undefined}
                disabled={!hasClipboard}
                onClick={() => {
                  onPaste();
                }}
              >
                <ClipboardPaste size={14} />
                Paste
              </MenuItem>
            </MaybeHint>
            {hasShift && (
              <>
                <div className="dg-menu-divider" />
                <MenuItem
                  className="dg-menu-item--danger"
                  onClick={() => {
                    onClear();
                  }}
                >
                  <Trash2 size={14} />
                  Clear day
                </MenuItem>
              </>
            )}
          </>
        )}
        {canRequest && hasShift && (
          <>
            {canEdit && <div className="dg-menu-divider" />}
            {onNeedCoverage && (
              <MenuItem
                className="dg-menu-item--accent"
                onClick={() => {
                  onNeedCoverage();
                }}
              >
                <UserPlus size={14} />
                Drop shift
              </MenuItem>
            )}
            {onProposeSwap && (
              <MenuItem
                className="dg-menu-item--accent"
                onClick={() => {
                  onProposeSwap();
                }}
              >
                <ArrowLeftRight size={14} />
                Swap
              </MenuItem>
            )}
          </>
        )}
        {hasShift && hasActiveRequest && (
          <>
            {canEdit && <div className="dg-menu-divider" />}
            <div
              style={{
                padding: "8px 14px",
                fontSize: "var(--dg-fs-caption)",
                color: "var(--dg-color-warning-text)",
                fontStyle: "italic",
              }}
            >
              Request already active
            </div>
            {onViewRequest && (
              <MenuItem
                className="dg-menu-item--accent"
                onClick={() => {
                  onViewRequest();
                }}
              >
                <Eye size={14} />
                View request
              </MenuItem>
            )}
          </>
        )}
      </MenuContent>
    </Menu>
  );
}
