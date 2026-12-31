import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
} from "react";
import { useLatestRef } from "@/hooks/useLatestRef";
import { useUnsavedChangesPrompt } from "@/components/ui/use-unsaved-changes-prompt";
import type { UnsavedChangesSave } from "@/components/UnsavedChangesDialog";
import { lockPageScroll } from "@/lib/page-scroll-lock";

/** Matches .dg-panel's exit animation duration in globals.css. */
export const SLIDEOVER_CLOSE_MS = 200;

/** Mounted panels, oldest first; only the most recent one answers Escape. */
const escapeStack: RefObject<() => void>[] = [];

/**
 * Closes the panel on Escape from anywhere in the document, so it works
 * whether or not focus is inside the panel. Only the top-most mounted panel
 * responds, and a modal stacked above it (ConfirmDialog, Modal) owns the key
 * instead, so Escape never yanks the panel out from under an open dialog.
 */
export function useSlideoverEscape(onEscape: () => void) {
  const onEscapeRef = useLatestRef(onEscape);

  useEffect(() => {
    escapeStack.push(onEscapeRef);
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (escapeStack[escapeStack.length - 1] !== onEscapeRef) return;
      if (document.querySelector(".dg-modal-overlay")) return;
      onEscapeRef.current();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const index = escapeStack.lastIndexOf(onEscapeRef);
      if (index !== -1) escapeStack.splice(index, 1);
    };
  }, [onEscapeRef]);
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/**
 * Moves focus into the panel when it opens, keeps Tab inside it, and gives
 * focus back to what opened it. The panel itself takes focus rather than its
 * first control, so opening one never pops a menu or a phone's keyboard. A
 * menu or dialog opened from the panel is drawn outside it and keeps its own.
 */
function useSlideoverFocus() {
  const panelRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const opener = document.activeElement;
    const panel = panelRef.current;
    if (panel && !panel.contains(opener)) panel.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      const left = !active || active === document.body || panel?.contains(active);
      if (left && opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  const onKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (event.key !== "Tab" || event.defaultPrevented || !panel) return;
    // React also reports keys from a menu this panel drew elsewhere.
    if (!panel.contains(event.target as Node)) return;
    const controls = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (element) => element.getClientRects().length > 0,
    );
    const first = controls[0];
    const last = controls.at(-1);
    const active = document.activeElement;
    if (!first || !last) return;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }, []);

  return { ref: panelRef, tabIndex: -1, onKeyDown };
}

/**
 * Shared open/close animation state for every slide-over panel (the shift
 * editor, staff detail panels, coverage/publish-history/requests panels,
 * etc). `close()` starts the exit animation immediately and defers the real
 * unmount (`onClose`) until it finishes, so the panel is still mounted - and
 * animating - for the full CSS transition instead of vanishing the instant
 * the caller's state flips.
 *
 * Also locks page scroll for as long as the panel is mounted, so the
 * darkened backdrop content can't be scrolled underneath it, and closes on
 * Escape. Pass `escape: false` to handle Escape yourself (for example behind
 * an unsaved-changes guard) via `useSlideoverEscape`.
 *
 * Spread `panelProps` on the panel element so it takes keyboard focus.
 *
 * Pass `unsaved` for a panel that edits: then `close()` (Escape, the backdrop,
 * the X) asks before throwing the edits away, and the caller renders
 * `unsavedChangesDialog`. `forceClose()` skips the question, for a close that
 * follows a save.
 */
export function useSlideoverClose(
  onClose: () => void,
  {
    escape = true,
    unsaved,
  }: {
    escape?: boolean;
    unsaved?: {
      hasUnsavedChanges: boolean;
      onSave?: UnsavedChangesSave;
      /** False when a successful save already closes the panel itself. */
      closeAfterSave?: boolean;
    };
  } = {},
) {
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const onCloseRef = useLatestRef(onClose);

  useLayoutEffect(() => lockPageScroll(), []);

  const forceClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setTimeout(() => {
      onCloseRef.current();
    }, SLIDEOVER_CLOSE_MS);
  }, [onCloseRef]);

  const { requestClose, unsavedChangesDialog } = useUnsavedChangesPrompt({
    hasUnsavedChanges: Boolean(unsaved?.hasUnsavedChanges),
    onDiscard: forceClose,
    onSave: unsaved?.onSave,
    onSaved: unsaved?.closeAfterSave === false ? undefined : forceClose,
  });

  const close = useCallback(() => {
    if (requestClose()) forceClose();
  }, [forceClose, requestClose]);

  useSlideoverEscape(escape ? close : () => {});

  const panelProps = useSlideoverFocus();

  return { closing, close, forceClose, unsavedChangesDialog, panelProps };
}
