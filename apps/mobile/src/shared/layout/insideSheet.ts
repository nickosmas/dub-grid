import { createContext, useContext } from "react";

/**
 * Whether the subtree is rendered inside a sheet, or a confirmation's card.
 *
 * Shared surfaces are used on both pages and sheets, so they read this rather
 * than taking a prop: a prop is something a call site can forget.
 */
export const InsideSheetContext = createContext(false);

/** True when the caller is somewhere beneath a sheet or a confirmation. */
export function useIsInsideSheet(): boolean {
  return useContext(InsideSheetContext);
}
