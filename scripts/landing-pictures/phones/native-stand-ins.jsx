// What a browser can't draw, standing in for each native module the app's
// components import. server.mjs maps the module names here.
import { createContext, createElement, useContext } from "react";
import { View } from "react-native";

import symbols from "./symbols.json";

const nothing = () => null;
const noop = () => {};
const passThrough = ({ children }) => children ?? null;

export default passThrough;

// expo-symbols
export function SymbolView({ name, size = 24, tintColor }) {
  const symbol = symbols[name];
  if (!symbol) throw new Error(`${name} isn't in symbols.json. Add it with trace-symbols.swift.`);
  const scale = size / Math.max(symbol.width, symbol.height);
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <svg
        data-symbol={name}
        width={symbol.width * scale}
        height={symbol.height * scale}
        viewBox={`0 0 ${symbol.width} ${symbol.height}`}
        style={{ flex: "none", color: tintColor }}
      >
        <path d={symbol.path} fill={tintColor} fillRule="evenodd" />
      </svg>
    </View>
  );
}
export const unstable_getMaterialSymbolSourceAsync = async () => null;

// expo-linear-gradient
export function LinearGradient({ colors, locations, start, end, style, children, ...rest }) {
  const from = start ?? { x: 0.5, y: 0 };
  const to = end ?? { x: 0.5, y: 1 };
  const angle = Math.round((Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI);
  const stops = colors.map((color, index) =>
    locations ? `${color} ${locations[index] * 100}%` : color,
  );
  const backgroundImage = `linear-gradient(${angle}deg,${stops.join(",")})`;
  return (
    <View {...rest} style={[style, { backgroundImage }]}>
      {children}
    </View>
  );
}

// expo-glass-effect: a browser has no Liquid Glass, so it keeps only its tint.
export const GlassView = ({ children, style, tintColor }) => (
  <View style={[style, tintColor && { backgroundColor: tintColor }]}>{children}</View>
);
export const GlassContainer = passThrough;
export const isLiquidGlassAvailable = () => false;
export const isGlassEffectAPIAvailable = () => false;

// expo-router and React Navigation
export const router = {
  push: noop,
  back: noop,
  replace: noop,
  navigate: noop,
  setParams: noop,
  dismissTo: noop,
  canGoBack: () => false,
};
const navigation = { addListener: () => noop, setOptions: noop, getParent: noop };
export const useRouter = () => router;
export const useNavigation = () => navigation;
export const useRootNavigationState = () => ({});
export const useLocalSearchParams = () => ({});
export const useGlobalSearchParams = () => ({});
export const usePathname = () => "/";
export const useSegments = () => [];
export const useIsFocused = () => true;
export const useFocusEffect = noop;
export const useScrollToTop = noop;
export const usePreventRemove = noop;
export const useHeaderHeight = () => 0;
export const HeaderHeightContext = createContext(0);
export const DefaultTheme = {};
export const ThemeProvider = passThrough;
export const Link = passThrough;
export const Redirect = nothing;
export const Slot = nothing;
export const Stack = Object.assign(() => null, {
  Screen: nothing,
  SearchBar: nothing,
  Header: nothing,
  Toolbar: nothing,
});
export const Tabs = Stack;
export const NativeTabs = Stack;

// Who the app is signed in as; each phone provides its own.
export const Session = createContext({ accessToken: null, bootstrap: undefined });
export const useAccessToken = () => useContext(Session).accessToken;
export const buildBootstrapQueryKey = (accessToken) => ["mobile", "bootstrap", accessToken];
export const useBootstrap = () => ({ data: useContext(Session).bootstrap });
export const createClient = () => ({
  auth: {
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: noop } } }),
    getSession: async () => ({ data: { session: null } }),
  },
});

// @expo/ui, react-native-screens and the rest
export const Host = passThrough;
export const BottomSheet = passThrough;
export const BottomSheetView = ({ children, style }) => <View style={style}>{children}</View>;
export const BottomSheetScrollView = ({ children, contentContainerStyle }) => (
  <View style={contentContainerStyle}>{children}</View>
);
export const Menu = passThrough;
export const MenuView = passThrough;
export const Button = passThrough;
export const BlurView = ({ children, style }) => (
  <View style={[style, { backdropFilter: "blur(20px)" }]}>{children}</View>
);
export const Image = nothing;
export const StatusBar = nothing;
export const Screen = passThrough;
export const ScreenStack = passThrough;
/** A split view's pane, without the bar and large title iOS draws over it. */
export const ScreenStackItem = ({ children }) => <View style={{ flex: 1 }}>{children}</View>;
export const FullWindowOverlay = passThrough;
export const enableScreens = noop;
export const featureFlags = { experiment: {} };

// react-native-svg
const flatten = (style) =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : (style ?? {});
export const svgElement = (tag) =>
  function SvgElement({ children, style, testID: _testID, ...props }) {
    return createElement(tag, { ...props, style: flatten(style) }, children);
  };
