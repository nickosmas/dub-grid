import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NativeTabBarPresenceProvider } from "../navigation/NativeTabBarPresence";
import { mobileSpacing } from "../theme/tokens";

const nativeScrollTo = vi.fn();
const nativeScrollToOffset = vi.fn();
// Mutable so a test can stand the screen under a real notch. The default 8 is
// deliberately small: it is also the floor the sticky header pads by, so a test
// that wants to see the inset applied has to raise it first.
const safeAreaInsets = vi.hoisted(() => ({ top: 8, right: 0, bottom: 14, left: 0 }));

function pickDomProps(input: Record<string, any>) {
  const output: Record<string, any> = {};

  for (const [key, value] of Object.entries(input)) {
    if (
      key === "children" ||
      key === "contentContainerStyle" ||
      key === "refreshControl" ||
      key === "style" ||
      key === "keyboardShouldPersistTaps" ||
      key === "contentInsetAdjustmentBehavior" ||
      key === "automaticallyAdjustContentInsets" ||
      key === "automaticallyAdjustsScrollIndicatorInsets" ||
      key === "keyboardDismissMode" ||
      key === "scrollEventThrottle" ||
      key === "onLayout" ||
      key === "contentInset" ||
      key === "contentOffset"
    ) {
      continue;
    }

    if (key === "accessibilityLabel") {
      output["aria-label"] = value;
      continue;
    }

    if (key === "accessibilityRole") {
      output.role = value;
      continue;
    }

    if (key === "accessibilityState") {
      const state = value as { disabled?: boolean; selected?: boolean };
      if (state.disabled !== undefined) {
        output["aria-disabled"] = String(state.disabled);
      }
      if (state.selected !== undefined) {
        output["aria-selected"] = String(state.selected);
      }
      continue;
    }

    if (key === "testID") {
      output["data-testid"] = value;
      continue;
    }

    output[key] = value;
  }

  return output;
}

vi.mock("react-native", async () => {
  const React = await import("react");
  let layoutOffset = 0;

  const View = ({ children, onLayout, style, ...props }: Record<string, any>) => {
    const layoutYRef = React.useRef<number | null>(null);

    if (layoutYRef.current == null) {
      layoutYRef.current = layoutOffset;
      layoutOffset += 120;
    }

    React.useEffect(() => {
      onLayout?.({
        nativeEvent: {
          layout: {
            x: 0,
            y: layoutYRef.current ?? 0,
            width: 0,
            height: 100,
          },
        },
      });
    }, [onLayout]);

    return React.createElement(
      "div",
      { ...pickDomProps(props), "data-style": JSON.stringify(style ?? null) },
      children as React.ReactNode,
    );
  };

  const Text = ({ children, ...props }: Record<string, any>) =>
    React.createElement("span", pickDomProps(props), children as React.ReactNode);

  const ScrollView = React.forwardRef<{ scrollTo: () => void }, Record<string, any>>(
    (
      { children, contentContainerStyle, contentInset, contentOffset, refreshControl, ...props },
      ref,
    ) => {
      React.useImperativeHandle(
        ref,
        () => ({
          scrollTo: nativeScrollTo,
        }),
        [],
      );

      // iOS mounts the refresh control as the scroll view's first child,
      // ahead of the content container; the tests below rely on that shape.
      return React.createElement(
        "div",
        {
          ...pickDomProps(props),
          "data-content-container-style": JSON.stringify(contentContainerStyle),
          "data-content-inset": JSON.stringify(contentInset ?? null),
          "data-content-offset": JSON.stringify(contentOffset ?? null),
          "data-content-inset-adjustment-behavior": props.contentInsetAdjustmentBehavior,
          "data-automatically-adjust-content-insets": props.automaticallyAdjustContentInsets
            ? "true"
            : "false",
          "data-automatically-adjusts-scroll-indicator-insets":
            props.automaticallyAdjustsScrollIndicatorInsets ? "true" : "false",
          "data-always-bounce-horizontal": props.alwaysBounceHorizontal ? "true" : "false",
          "data-directional-lock-enabled": props.directionalLockEnabled ? "true" : "false",
          "data-keyboard-dismiss-mode": props.keyboardDismissMode,
          "data-testid": "screen-scroll-view",
        },
        refreshControl as React.ReactNode,
        children as React.ReactNode,
      );
    },
  );
  const Pressable = ({ children, onPress, disabled, style, ...props }: Record<string, any>) =>
    React.createElement(
      "button",
      {
        type: "button",
        disabled,
        onClick: onPress as (() => void) | undefined,
        ...pickDomProps(props),
        "data-style": JSON.stringify(
          typeof style === "function" ? style({ pressed: false }) : (style ?? null),
        ),
      },
      children as React.ReactNode,
    );

  // Renders every item so list-mode tests can assert the header/items/footer
  // order and the shared scroll props; virtualization itself is native.
  const FlatList = React.forwardRef<{ scrollToOffset: () => void }, Record<string, any>>(
    (
      {
        data,
        renderItem,
        keyExtractor,
        ListHeaderComponent,
        ListHeaderComponentStyle,
        ListFooterComponent,
        ItemSeparatorComponent,
        contentContainerStyle,
        refreshControl,
        ...props
      },
      ref,
    ) => {
      React.useImperativeHandle(ref, () => ({ scrollToOffset: nativeScrollToOffset }), []);
      const items = (data as unknown[]).map((item, index) =>
        React.createElement(
          React.Fragment,
          { key: keyExtractor(item, index) },
          index > 0 && ItemSeparatorComponent ? React.createElement(ItemSeparatorComponent) : null,
          renderItem({ item, index }),
        ),
      );
      return React.createElement(
        "div",
        {
          ...pickDomProps(props),
          "data-content-container-style": JSON.stringify(contentContainerStyle),
          "data-content-inset-adjustment-behavior": props.contentInsetAdjustmentBehavior,
          "data-remove-clipped-subviews": String(props.removeClippedSubviews),
          "data-testid": "screen-flat-list",
        },
        refreshControl as React.ReactNode,
        React.createElement(
          "div",
          {
            "data-testid": "screen-list-header",
            "data-style": JSON.stringify(ListHeaderComponentStyle ?? null),
          },
          ListHeaderComponent as React.ReactNode,
        ),
        ...items,
        ListFooterComponent as React.ReactNode,
      );
    },
  );

  return {
    FlatList,
    Keyboard: { isVisible: () => false },
    unstable_TextAncestorContext: React.createContext(false),
    Dimensions: {
      get: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }),
      addEventListener: () => ({ remove: () => {} }),
    },
    Platform: {
      OS: "ios",
    },
    Pressable,
    RefreshControl: ({ enabled, refreshing }: Record<string, any>) =>
      React.createElement("div", {
        "data-testid": "refresh-control",
        "data-enabled": String(enabled ?? true),
        "data-refreshing": String(refreshing),
      }),
    ScrollView,
    StyleSheet: {
      absoluteFillObject: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      },
      create: <T,>(value: T) => value,
    },
    Text,
    View,
    // Reanimated's test stub wraps it; nothing here draws one.
    Image: View,
    useWindowDimensions: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }),
  };
});

// No page here sits on Home's wash.
vi.mock("../layout/WashInk", () => ({
  useWashInkTick: () => null,
  useWashInk: () => ({ ref: undefined, tone: null, onLayout: () => undefined }),
}));

vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: () => null,
}));

vi.mock("react-native-safe-area-context", async () => {
  const React = await import("react");

  return {
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) =>
      React.createElement("div", {}, children),
    // Reports what UIKit gives a page under a large title and above the tab
    // bar on an iPhone 17 Pro.
    SafeAreaListener: ({ onChange }: { onChange: (data: unknown) => void }) => {
      React.useEffect(() => {
        onChange({
          insets: { top: 168, right: 0, bottom: 83, left: 0 },
          frame: { x: 0, y: 0, width: 402, height: 874 },
        });
      }, [onChange]);
      return null;
    },
    useSafeAreaInsets: () => ({ ...safeAreaInsets }),
  };
});

let Screen: (typeof import("./Screen"))["Screen"];
let Card: (typeof import("./Screen"))["Card"];

beforeAll(async () => {
  const screenModule = await import("./Screen");
  Screen = screenModule.Screen;
  Card = screenModule.Card;
});

/** The sticky-header shell is the View wrapping whatever `stickyHeader` renders. */
function getStickyHeaderShellPaddingTop(): number | undefined {
  const shell = screen.getByText("Header").parentElement;
  const style = JSON.parse(shell?.getAttribute("data-style") ?? "null") as unknown;
  const layers = Array.isArray(style) ? style : [style];
  return layers.reduce<number | undefined>((found, layer) => {
    const value = (layer as { paddingTop?: number } | null)?.paddingTop;
    return typeof value === "number" ? value : found;
  }, undefined);
}

describe("Screen", () => {
  beforeEach(() => {
    nativeScrollTo.mockClear();
    safeAreaInsets.top = 8;
  });

  it("exposes the scroll view as the top-level element for native header scroll tracking", () => {
    const { container } = render(
      <Screen>
        <div>Content</div>
      </Screen>,
    );

    const scrollView = screen.getByTestId("screen-scroll-view");

    expect(container.firstElementChild).toBe(scrollView);
    expect(scrollView.getAttribute("data-content-inset-adjustment-behavior")).toBe("automatic");
    expect(scrollView.getAttribute("data-automatically-adjust-content-insets")).toBe("true");
    expect(scrollView.getAttribute("data-automatically-adjusts-scroll-indicator-insets")).toBe(
      "true",
    );
    expect(scrollView.getAttribute("data-keyboard-dismiss-mode")).toBe("interactive");
    expect(scrollView.getAttribute("data-always-bounce-horizontal")).toBe("false");
    expect(scrollView.getAttribute("data-directional-lock-enabled")).toBe("true");
  });

  it("applies bottom padding modes to the scroll content container", () => {
    render(
      <Screen bottomPaddingMode="tabbed">
        <div>Content</div>
      </Screen>,
    );

    const scrollView = screen.getByTestId("screen-scroll-view");
    const contentStyle = JSON.parse(
      scrollView.getAttribute("data-content-container-style") ?? "{}",
    );

    expect(contentStyle.paddingBottom).toBe(86);
  });

  it("renders a footer as a shallow sibling of the scroll view, not inside or wrapping it", () => {
    const { container } = render(
      <Screen footer={<span>Footer content</span>}>
        <div>Content</div>
      </Screen>,
    );

    const scrollView = screen.getByTestId("screen-scroll-view");
    const footerText = screen.getByText("Footer content");

    expect(scrollView.contains(footerText)).toBe(false);
    // Supplying only `footer` (no stickyHeader/renderOverlay) must keep the
    // scroll view a top-level element rather than nesting it inside an extra
    // wrapping View — iOS's native large-title collapse only tracks a scroll
    // view that shallow, and an intervening wrapper silently breaks it.
    expect(container.firstElementChild).toBe(scrollView);
    expect(container.contains(footerText)).toBe(true);
  });

  it("keeps the scroll view top-level under an overlay, so a large title still collapses", () => {
    const { container } = render(
      <Screen footer={<span>Footer content</span>} renderOverlay={() => <span>Floating pill</span>}>
        <div>Content</div>
      </Screen>,
    );

    const scrollView = screen.getByTestId("screen-scroll-view");
    const pill = screen.getByText("Floating pill");

    // An overlay once wrapped the scroll view in a root View, and the
    // Requests and Past requests titles stopped collapsing (owner,
    // 2026-12-20).
    expect(container.firstElementChild).toBe(scrollView);
    expect(scrollView.contains(pill)).toBe(false);
    expect(container.contains(pill)).toBe(true);
  });

  it("gives scroll content a small gap instead of the full bottom-padding clearance once a footer takes over that job", () => {
    render(
      <Screen bottomPaddingMode="tabbed" footer={<span>Footer content</span>}>
        <div>Content</div>
      </Screen>,
    );

    const scrollView = screen.getByTestId("screen-scroll-view");
    const contentStyle = JSON.parse(
      scrollView.getAttribute("data-content-container-style") ?? "{}",
    );

    // 16 (mobileSpace.lg), not the 86 the same bottomPaddingMode produces with
    // no footer (see "applies bottom padding modes..." above) — the footer
    // now carries that clearance instead.
    expect(contentStyle.paddingBottom).toBe(16);
  });

  it("gives a tab-hidden footer only safe-area and breathing-room clearance", () => {
    render(
      <Screen bottomPaddingMode="tabbed" footer={<span>Footer content</span>}>
        <div>Content</div>
      </Screen>,
    );

    const footerText = screen.getByText("Footer content");
    const footerNode = footerText.parentElement;
    const footerStyle = JSON.parse(footerNode?.getAttribute("data-style") ?? "null");

    // This test is outside the iOS tab-layout provider, so only the 14pt
    // physical safe area and 16pt breathing room belong below the footer.
    expect(footerStyle).toEqual(
      expect.arrayContaining([expect.objectContaining({ paddingBottom: 30 })]),
    );
  });

  it("clears the native iOS tab bar for nested routes regardless of padding mode", () => {
    render(
      <NativeTabBarPresenceProvider>
        <Screen bottomPaddingMode="stack" footer={<span>Footer content</span>}>
          <div>Content</div>
        </Screen>
      </NativeTabBarPresenceProvider>,
    );

    const footerNode = screen.getByText("Footer content").parentElement;
    const footerStyle = JSON.parse(footerNode?.getAttribute("data-style") ?? "null");

    // 14pt safe area + UIKit's 49pt tab-bar content + 16pt breathing room.
    expect(footerStyle).toEqual(
      expect.arrayContaining([expect.objectContaining({ paddingBottom: 79 })]),
    );
  });

  it("keeps no room under the footer for a tab bar that stands in the side column", () => {
    Object.assign(safeAreaInsets, { top: 0, right: 74 });
    try {
      render(
        <NativeTabBarPresenceProvider>
          <Screen bottomPaddingMode="tabbed" footer={<span>Footer content</span>}>
            <div>Page body</div>
          </Screen>
        </NativeTabBarPresenceProvider>,
      );

      const footerNode = screen.getByText("Footer content").parentElement;
      const footerStyle = JSON.parse(footerNode?.getAttribute("data-style") ?? "null");
      expect(footerStyle).toEqual(
        expect.arrayContaining([expect.objectContaining({ paddingBottom: 16 })]),
      );
    } finally {
      Object.assign(safeAreaInsets, { top: 8, right: 0 });
    }
  });

  it("renders a virtualized list with the children as its header", () => {
    const scrollViewRef = { current: null } as {
      current: { scrollTo: (o: unknown) => void } | null;
    };
    render(
      <Screen
        list={{
          data: ["a", "b", "c"],
          keyExtractor: (item) => item,
          renderItem: (item) => <span>row {item}</span>,
          itemSeparator: <hr />,
          listFooter: <span>Load more</span>,
        }}
        onRefresh={() => undefined}
        scrollViewRef={scrollViewRef as never}
      >
        <div>Search</div>
      </Screen>,
    );

    const list = screen.getByTestId("screen-flat-list");
    expect(screen.queryByTestId("screen-scroll-view")).toBeNull();
    expect(list.getAttribute("data-content-inset-adjustment-behavior")).toBe("automatic");
    // A sheet in the header is a zero-height native view Android would detach.
    expect(list.getAttribute("data-remove-clipped-subviews")).toBe("false");
    expect(JSON.parse(list.getAttribute("data-content-container-style") ?? "{}")).toMatchObject({
      minHeight: 874 - 168 - 83,
    });
    // Header, rows in order with separators between them, footer last.
    const text = list.textContent ?? "";
    expect(text.indexOf("Search")).toBeLessThan(text.indexOf("row a"));
    expect(text.indexOf("row c")).toBeLessThan(text.indexOf("Load more"));
    expect(list.querySelectorAll("hr")).toHaveLength(2);
    expect(screen.getByTestId("refresh-control")).toBeInTheDocument();
    // With rows the header keeps a section gap above the first one and does
    // not stretch.
    expect(
      JSON.parse(screen.getByTestId("screen-list-header").getAttribute("data-style") ?? "null"),
    ).toEqual({ paddingBottom: mobileSpacing.sectionGap });

    scrollViewRef.current?.scrollTo({ y: 40, animated: false });
    expect(nativeScrollToOffset).toHaveBeenCalledWith({ offset: 40, animated: false });
  });

  it("lets a list screen choose a tighter gap between its header and first row", () => {
    render(
      <Screen
        list={{
          data: ["a"],
          keyExtractor: (item) => item,
          renderItem: (item) => <span>{item}</span>,
          headerGap: 12,
        }}
      >
        <div>Header</div>
      </Screen>,
    );

    expect(
      JSON.parse(screen.getByTestId("screen-list-header").getAttribute("data-style") ?? "null"),
    ).toEqual({ paddingBottom: 12 });
  });

  it("lets a fillScreen state in the header claim the page when the list is empty", () => {
    render(
      <Screen list={{ data: [], keyExtractor: (item: string) => item, renderItem: () => null }}>
        <div>Nothing here</div>
      </Screen>,
    );

    expect(
      JSON.parse(screen.getByTestId("screen-list-header").getAttribute("data-style") ?? "null"),
    ).toMatchObject({ flexGrow: 1 });
  });

  it("forwards scroll events to callers", () => {
    const handleScroll = vi.fn();

    render(
      <Screen onScroll={handleScroll} scrollEventThrottle={16}>
        <div>Content</div>
      </Screen>,
    );

    fireEvent.scroll(screen.getByTestId("screen-scroll-view"));

    expect(handleScroll).toHaveBeenCalledTimes(1);
  });

  describe("a page resting under its large title", () => {
    const scrollTo = (y: number) => {
      const scrollView = screen.getByTestId("screen-scroll-view");
      const event = createEvent.scroll(scrollView);
      Object.assign(event, { contentOffset: { x: 0, y } });
      fireEvent(scrollView, event);
    };

    beforeEach(() => {
      vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
        run(0);
        return 0;
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("goes back to rest when content changing in place throws it under the header", () => {
      render(
        <Screen>
          <div>Content</div>
        </Screen>,
      );
      scrollTo(-136);
      nativeScrollTo.mockClear();

      scrollTo(0);

      expect(nativeScrollTo).toHaveBeenCalledWith({ y: -136, animated: false });
    });

    it("goes back to rest when content changing in place pushes it past its top", () => {
      render(
        <Screen>
          <div>Content</div>
        </Screen>,
      );
      scrollTo(-136);
      nativeScrollTo.mockClear();

      scrollTo(-170);

      expect(nativeScrollTo).toHaveBeenCalledWith({ y: -136, animated: false });
    });

    it("leaves a scroll that moves step by step alone", () => {
      render(
        <Screen>
          <div>Content</div>
        </Screen>,
      );
      scrollTo(-136);
      nativeScrollTo.mockClear();

      scrollTo(-120);
      scrollTo(-90);
      scrollTo(40);

      expect(nativeScrollTo).not.toHaveBeenCalled();
    });
  });

  it("keeps the page mounted when scrolling is locked for a skeleton", () => {
    const { rerender } = render(
      <Screen onRefresh={vi.fn()} scrollEnabled>
        <div>Body</div>
      </Screen>,
    );
    const body = screen.getByText("Body");
    expect(screen.getByTestId("refresh-control")).toHaveAttribute("data-enabled", "true");

    rerender(
      <Screen onRefresh={vi.fn()} scrollEnabled={false}>
        <div>Body</div>
      </Screen>,
    );

    // The refresh control is the scroll view's first child on iOS. Dropping it
    // for the skeleton moved the content to that slot and React remounted
    // everything in it, a presented sheet included. It stays, disarmed.
    expect(screen.getByTestId("refresh-control")).toHaveAttribute("data-enabled", "false");
    expect(screen.getByText("Body")).toBe(body);
  });

  it("keeps the same scroll view as an overlay comes and goes", () => {
    const { rerender } = render(
      <Screen>
        <div>Content</div>
      </Screen>,
    );
    const scrollView = screen.getByTestId("screen-scroll-view");

    rerender(
      <Screen renderOverlay={() => <span>Switching</span>}>
        <div>Content</div>
      </Screen>,
    );
    expect(screen.getByTestId("screen-scroll-view")).toBe(scrollView);

    rerender(
      <Screen>
        <div>Content</div>
      </Screen>,
    );
    expect(screen.getByTestId("screen-scroll-view")).toBe(scrollView);
  });

  it("renders a page background behind everything and lets the sticky header paint its own slice", () => {
    render(
      <Screen
        pageBackground={<span>Page wash</span>}
        stickyHeader={<span>Header</span>}
        stickyHeaderBackground={<span>Header wash</span>}
      >
        <div>Body</div>
      </Screen>,
    );

    expect(screen.getByText("Page wash")).toBeInTheDocument();
    // The header's wash lives inside the header's shell, next to its content.
    expect(screen.getByText("Header wash").parentElement).toBe(
      screen.getByText("Header").parentElement,
    );
  });

  it("pads a non-scrolling sticky header by the top safe-area inset, the same as a scrolling one", () => {
    safeAreaInsets.top = 59;

    const { unmount } = render(
      <Screen scrollEnabled={false} stickyHeader={<span>Header</span>}>
        <div>Skeleton</div>
      </Screen>,
    );
    const nonScrollingPadding = getStickyHeaderShellPaddingTop();
    unmount();

    render(
      <Screen stickyHeader={<span>Header</span>}>
        <div>Body</div>
      </Screen>,
    );

    expect(nonScrollingPadding).toBe(59);
    expect(getStickyHeaderShellPaddingTop()).toBe(nonScrollingPadding);
  });

  it("keeps the sticky header off the top edge on a device with no inset", () => {
    safeAreaInsets.top = 0;

    render(
      <Screen scrollEnabled={false} stickyHeader={<span>Header</span>}>
        <div>Skeleton</div>
      </Screen>,
    );

    expect(getStickyHeaderShellPaddingTop()).toBe(8);
  });

  it("renders overlays with the measured sticky header height", () => {
    render(
      <Screen
        renderOverlay={({ stickyHeaderHeight }) => <span>{`Overlay ${stickyHeaderHeight}`}</span>}
        stickyHeader={<span>Header</span>}
      >
        <div>Body</div>
      </Screen>,
    );

    expect(screen.getByText("Overlay 100")).toBeInTheDocument();
  });

  it("puts the sticky header above the scroll view in the page's flow, so the page starts right under it", () => {
    render(
      <Screen refreshing={false} onRefresh={() => undefined} stickyHeader={<span>Header</span>}>
        <div>Body</div>
      </Screen>,
    );

    const scrollView = screen.getByTestId("screen-scroll-view");
    const header = screen.getByText("Header");
    const contentStyle = JSON.parse(
      scrollView.getAttribute("data-content-container-style") ?? "{}",
    );

    // A floating header needed an inset that only landed once it had
    // measured, and the page drew under the header for a frame first.
    expect(header.compareDocumentPosition(scrollView) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(scrollView.contains(header)).toBe(false);
    expect(JSON.parse(scrollView.getAttribute("data-content-inset") ?? "null")).toBeNull();
    expect(contentStyle.paddingTop).toBeUndefined();
    expect(nativeScrollTo).not.toHaveBeenCalled();
  });

  it("scrolls a caller's scrollTo(y: 0) to the true top of the page", () => {
    const scrollViewRef: {
      current: { scrollTo: (opts: { y?: number; animated?: boolean }) => void } | null;
    } = { current: null };

    render(
      <Screen scrollViewRef={scrollViewRef as any} stickyHeader={<span>Header</span>}>
        <div>Body</div>
      </Screen>,
    );

    scrollViewRef.current?.scrollTo({ y: 0, animated: false });

    expect(nativeScrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  });
});

describe("Screen under a native header on iOS", () => {
  it("fills only the height between the header and the tab bar, so a page that fits springs back", () => {
    render(
      <Screen>
        <div>Nothing here yet</div>
      </Screen>,
    );

    const contentStyle = JSON.parse(
      screen.getByTestId("screen-scroll-view").getAttribute("data-content-container-style") ?? "{}",
    );

    // Filling the whole scroll view left the header and tab bar insets UIKit
    // adds as room to scroll, and the page stayed wherever it was let go.
    expect(contentStyle.minHeight).toBe(874 - 168 - 83);
    expect(contentStyle.flexGrow).toBeUndefined();
  });
});

describe("Card", () => {
  it("renders a header-right See all control that calls back", () => {
    const onSeeAll = vi.fn();
    render(<Card title="Open shifts" onSeeAll={onSeeAll} />);

    fireEvent.click(screen.getByRole("button", { name: "See all: Open shifts" }));

    expect(onSeeAll).toHaveBeenCalledTimes(1);
  });

  it("renders the title and body", () => {
    render(<Card title="Plain card" body="Some body text" />);

    expect(screen.getByText("Plain card")).toBeInTheDocument();
    expect(screen.getByText("Some body text")).toBeInTheDocument();
  });

  it("renders header accessory content", () => {
    render(<Card title="With accessory" headerAccessory={<span>Badge</span>} />);

    expect(screen.getByText("Badge")).toBeInTheDocument();
  });
});
