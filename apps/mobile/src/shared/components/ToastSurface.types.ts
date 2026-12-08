export type ToastSurfaceTone = "error" | "success" | "info" | "warning";

export type ToastSurfaceProps = {
  testID: string;
  tone: ToastSurfaceTone;
  title?: string;
  message: string;
  /** The offline notice, which takes its own symbol on iOS. */
  isOfflineNotice?: boolean;
  /** A button on the right; the provider dismisses the toast before it runs. */
  action?: { label: string; onPress: () => void };
  onDismiss: () => void;
};
