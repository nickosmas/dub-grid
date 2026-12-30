import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReactNativeModule,
  createSafeAreaContextModule,
  emitKeyboardEvent,
} from "../../test/native";

type NativeSheetProps = {
  enablePanDownToClose?: boolean;
  onClose?: () => void;
  handleComponent?: null;
  index?: number;
  snapPoints?: (number | string)[];
};

type SheetListProps = {
  automaticallyAdjustKeyboardInsets?: boolean;
  contentContainerStyle?: unknown;
  keyboardDismissMode?: string;
  style?: unknown;
};

const nativeSheet = vi.hoisted(() => ({
  bottomInset: 0,
  list: null as SheetListProps | null,
  props: null as NativeSheetProps | null,
  indexes: [] as (number | undefined)[],
}));

vi.mock("@expo/ui/community/bottom-sheet", () => ({
  default: (props: NativeSheetProps & { children: ReactNode }) => {
    nativeSheet.props = props;
    nativeSheet.indexes.push(props.index);
    return <div>{props.children}</div>;
  },
  BottomSheetView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  BottomSheetScrollView: (props: SheetListProps & { children: ReactNode }) => {
    nativeSheet.list = props;
    return <div>{props.children}</div>;
  },
}));
vi.mock("react-native-safe-area-context", async () => ({
  ...createSafeAreaContextModule(await import("react")),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: nativeSheet.bottomInset, left: 0 }),
}));
/** The native sheet, loaded fresh for one platform: it reads `Platform.OS` once. */
async function loadSheet(platformOS: "ios" | "android") {
  vi.resetModules();
  vi.doMock("react-native", async () =>
    createReactNativeModule(await import("react"), { platformOS }),
  );
  return import("./BottomSheetModal.native");
}

beforeEach(() => {
  nativeSheet.props = null;
  nativeSheet.indexes = [];
  nativeSheet.bottomInset = 0;
});

describe("BottomSheetModal (native) with unsaved changes", () => {
  it("lets a clean sheet be swiped, tapped or backed away", async () => {
    const { BottomSheetModal, SheetHeader } = await loadSheet("ios");
    render(
      <BottomSheetModal header={<SheetHeader title="Permissions" />} visible onDismiss={vi.fn()}>
        <span>Body</span>
      </BottomSheetModal>,
    );

    expect(nativeSheet.props?.enablePanDownToClose).toBe(true);
  });

  it("turns off the swipe, scrim and back while it holds unsaved changes", async () => {
    // Otherwise the native sheet closes before the guard can refuse, and Keep
    // editing leaves `visible` true with no sheet on screen.
    const { BottomSheetModal, SheetHeader } = await loadSheet("ios");
    const onDismiss = vi.fn();
    render(
      <BottomSheetModal
        hasUnsavedChanges
        header={<SheetHeader title="Permissions" />}
        visible
        onDismiss={onDismiss}
      >
        <span>Body</span>
      </BottomSheetModal>,
    );

    expect(nativeSheet.props?.enablePanDownToClose).toBe(false);
    // The close button still asks, through the same funnel.
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps them off while a save is in flight", async () => {
    const { BottomSheetModal } = await loadSheet("ios");
    render(
      <BottomSheetModal dismissDisabled visible onDismiss={vi.fn()}>
        <span>Body</span>
      </BottomSheetModal>,
    );

    expect(nativeSheet.props?.enablePanDownToClose).toBe(false);
  });

  it("gives Android a close button too, the one way out while the gestures are off", async () => {
    const { BottomSheetModal, SheetHeader } = await loadSheet("android");
    const onDismiss = vi.fn();
    const sheet = (dirty: boolean) => (
      <BottomSheetModal
        hasUnsavedChanges={dirty}
        header={<SheetHeader title="Permissions" />}
        visible
        onDismiss={onDismiss}
      >
        <span>Body</span>
      </BottomSheetModal>
    );
    const view = render(sheet(false));
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();

    view.rerender(sheet(true));
    expect(nativeSheet.props?.enablePanDownToClose).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("reports only a dismissal the person made, not one the caller made by hiding it", async () => {
    const { BottomSheetModal } = await loadSheet("ios");
    const onDismiss = vi.fn();
    const view = render(
      <BottomSheetModal visible onDismiss={onDismiss}>
        <span>Body</span>
      </BottomSheetModal>,
    );

    view.rerender(
      <BottomSheetModal visible={false} onDismiss={onDismiss}>
        <span>Body</span>
      </BottomSheetModal>,
    );
    nativeSheet.props?.onClose?.();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe("BottomSheetModal (native) as a gate", () => {
  async function renderGate(platformOS: "ios" | "android") {
    const sheet = await loadSheet(platformOS);
    const { SheetActions } = await import("./BottomSheetModalDrawn");
    const { Button } = await import("./Button");
    const onAccept = vi.fn();
    render(
      <sheet.BottomSheetModal
        dismissDisabled
        footer={
          <SheetActions primaryAction={<Button label="Accept all" onPress={onAccept} />}>
            <Button label="Essential only" onPress={vi.fn()} tone="secondary" />
          </SheetActions>
        }
        header={<sheet.SheetHeader title="Your privacy" />}
        presentationKind="gate"
        visible
        onDismiss={vi.fn()}
      >
        <span>Body</span>
      </sheet.BottomSheetModal>,
    );
    return { onAccept };
  }

  it("is the native sheet on iOS, with no grabber, swipe or close button", async () => {
    const { onAccept } = await renderGate("ios");

    expect(nativeSheet.props).not.toBeNull();
    expect(nativeSheet.props?.handleComponent).toBeNull();
    expect(nativeSheet.props?.enablePanDownToClose).toBe(false);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    // Its answers stay at its foot rather than moving into the bar.
    expect(screen.getByRole("button", { name: "Essential only" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    expect(onAccept).toHaveBeenCalledTimes(1);
  });

  it("stays the drawn sheet on Android", async () => {
    await renderGate("android");

    expect(nativeSheet.props).toBeNull();
    expect(screen.getByRole("button", { name: "Accept all" })).toBeTruthy();
  });
});

describe("BottomSheetModal (native) opening for the first time", () => {
  it("measures a scrolling sheet's parts before it presents, so it opens at their height", async () => {
    // Presenting at a guess and correcting it mid-slide made iOS restart the
    // presentation: the sheet showed, vanished and showed again.
    const { BottomSheetModal, SheetHeader } = await loadSheet("ios");
    render(
      <BottomSheetModal
        header={<SheetHeader title="Drop shift" />}
        scrollable
        visible
        onDismiss={vi.fn()}
      >
        <span>Offer for pickup</span>
      </BottomSheetModal>,
    );

    expect(nativeSheet.indexes[0]).toBe(-1);
    expect(nativeSheet.props?.index).toBe(0);
    const [height] = nativeSheet.props?.snapPoints ?? [];
    // The grabber's space, the 100pt header and body the test layout reports,
    // less the home indicator the list runs past, and the sheet's padding.
    expect(typeof height).toBe("number");
    expect(height).toBeGreaterThan(200);
  });

  it("presents at once when its parts are already measured", async () => {
    const { BottomSheetModal } = await loadSheet("ios");
    const sheet = (visible: boolean) => (
      <BottomSheetModal scrollable visible={visible} onDismiss={vi.fn()}>
        <span>Offer for pickup</span>
      </BottomSheetModal>
    );
    const { rerender } = render(sheet(true));
    rerender(sheet(false));
    nativeSheet.indexes = [];
    rerender(sheet(true));

    expect(nativeSheet.indexes).toEqual([0]);
  });

  it("keeps the copy it measures out of reach and its fields from taking focus", async () => {
    const { BottomSheetModal, useIsMeasuringSheet } = await loadSheet("ios");
    const seen: boolean[] = [];
    function Probe() {
      seen.push(useIsMeasuringSheet());
      return null;
    }
    render(
      <BottomSheetModal scrollable visible onDismiss={vi.fn()}>
        <Probe />
      </BottomSheetModal>,
    );

    expect(seen).toContain(true);
    expect(seen.at(-1)).toBe(false);
  });

  it("presents a sheet that doesn't scroll at once, sized by the system", async () => {
    const { BottomSheetModal } = await loadSheet("ios");
    render(
      <BottomSheetModal visible onDismiss={vi.fn()}>
        <span>Body</span>
      </BottomSheetModal>,
    );

    expect(nativeSheet.indexes).not.toContain(-1);
  });
});

describe("BottomSheetModal (native) with the keyboard up", () => {
  const flat = (style: unknown): Record<string, number> =>
    Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

  it("closes the keyboard when a scrolling sheet is dragged", async () => {
    const { BottomSheetModal, SheetHeader } = await loadSheet("ios");
    render(
      <BottomSheetModal header={<SheetHeader title="Add" />} scrollable visible onDismiss={vi.fn()}>
        <span>Body</span>
      </BottomSheetModal>,
    );

    expect(nativeSheet.list?.keyboardDismissMode).toBe("on-drag");
  });

  it("ends its list where the sheet's page ends, with no blank space to scroll into", async () => {
    nativeSheet.bottomInset = 34;
    const { BottomSheetModal } = await loadSheet("ios");
    render(
      <BottomSheetModal scrollable visible onDismiss={vi.fn()}>
        <span>Body</span>
      </BottomSheetModal>,
    );
    const resting = flat(nativeSheet.list?.contentContainerStyle).paddingBottom;
    const underIndicator = -flat(nativeSheet.list?.style).marginBottom;
    expect(underIndicator).toBeGreaterThan(0);

    act(() => emitKeyboardEvent("keyboardWillShow", { endCoordinates: { height: 336 } }));

    // The system already shortens the page by the keyboard; adding its height
    // to the list as well let the sheet scroll into a blank screen.
    expect(nativeSheet.list?.automaticallyAdjustKeyboardInsets).toBeFalsy();
    expect(flat(nativeSheet.list?.style).marginBottom).toBeCloseTo(0);
    expect(flat(nativeSheet.list?.contentContainerStyle).paddingBottom).toBe(
      resting - underIndicator,
    );

    act(() => emitKeyboardEvent("keyboardWillHide"));
    expect(-flat(nativeSheet.list?.style).marginBottom).toBe(underIndicator);
  });
});

describe("BottomSheetModal (native) under the app lock", () => {
  async function lockedSheet() {
    const { BottomSheetModal } = await loadSheet("android");
    const { setAppLockSurface } = await import("../lib/app-lock");
    const lock = (engaged: boolean) =>
      act(() =>
        setAppLockSurface(
          engaged
            ? { engaged, failed: false, retrying: false, retry: vi.fn(), signOut: vi.fn() }
            : null,
        ),
      );
    const sheet = (visible: boolean) => (
      <BottomSheetModal visible={visible} onDismiss={vi.fn()}>
        <span>Body</span>
      </BottomSheetModal>
    );
    return { lock, sheet };
  }

  it("keeps an open sheet up, for the lock to cover", async () => {
    const { lock, sheet } = await lockedSheet();
    render(sheet(true));
    lock(true);
    expect(nativeSheet.props?.index).toBe(0);
    lock(false);
    expect(nativeSheet.props?.index).toBe(0);
  });

  it("holds a sheet asked for while locked until the lock lifts", async () => {
    const { lock, sheet } = await lockedSheet();
    const view = render(sheet(false));
    lock(true);
    view.rerender(sheet(true));
    expect(nativeSheet.props?.index).toBe(-1);
    lock(false);
    expect(nativeSheet.props?.index).toBe(0);
  });
});
