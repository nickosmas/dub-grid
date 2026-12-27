import { Button } from "./Button";
import type { BarActionProps } from "./sheet-bar-actions";

/**
 * The web build and the tests draw a page's bar action as a plain button. iOS
 * and Android draw it in the bar (`SheetBarAction.native.tsx`).
 */
export function BarAction({ action }: BarActionProps) {
  return <Button {...action} />;
}
