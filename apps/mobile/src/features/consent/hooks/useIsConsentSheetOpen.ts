import { createContext, useContext } from "react";

export const ConsentSheetOpenContext = createContext(false);

/** True while the privacy sheet is up, so its page can answer the shade over it. */
export function useIsConsentSheetOpen() {
  return useContext(ConsentSheetOpenContext);
}
