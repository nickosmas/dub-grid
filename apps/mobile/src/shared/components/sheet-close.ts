import { createContext, useContext } from "react";

export type SheetClose = {
  onClose: () => void;
  disabled: boolean;
  label: string;
};

/** Set inside a sheet that draws its own X; null in a gate, which is answered with its own buttons. */
export const SheetCloseContext = createContext<SheetClose | null>(null);

export function useSheetClose(): SheetClose | null {
  return useContext(SheetCloseContext);
}
