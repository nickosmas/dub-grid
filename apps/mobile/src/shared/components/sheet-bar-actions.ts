import type { ComponentProps } from "react";
import type { Button } from "./Button";

export type ButtonProps = ComponentProps<typeof Button>;

/** A button drawn in a page's top bar (`BarAction`). */
export type BarActionProps = {
  action: ButtonProps;
  kind: "primary" | "secondary";
  /** The page's title, so a label that repeats it can shorten to its verb. */
  title?: string;
};
