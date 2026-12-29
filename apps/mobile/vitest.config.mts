import path from "path";
import { defineConfig, mergeConfig } from "vitest/config";
import { sharedVitestConfig } from "../../vitest.shared";

export default defineConfig(async () => {
  const { default: react } = await import("@vitejs/plugin-react");

  return mergeConfig(sharedVitestConfig, {
    plugins: [react()],
    resolve: {
      dedupe: ["react", "react-dom"],
      alias: [
        {
          // One React/ReactDOM pair for the jsdom renderer: the app's own, which
          // its dependencies under apps/mobile/node_modules load directly.
          // Testing Library runs from its ESM build, inlined, so it takes this
          // pair too rather than requiring the workspace root's.
          find: /^react$/,
          replacement: path.resolve(__dirname, "./node_modules/react/index.js"),
        },
        {
          find: /^react-dom$/,
          replacement: path.resolve(__dirname, "./node_modules/react-dom/index.js"),
        },
        {
          find: /^react-dom\/client$/,
          replacement: path.resolve(__dirname, "./node_modules/react-dom/client.js"),
        },
        {
          find: /^react\/jsx-runtime$/,
          replacement: path.resolve(__dirname, "./node_modules/react/jsx-runtime.js"),
        },
        {
          find: /^react\/jsx-dev-runtime$/,
          replacement: path.resolve(__dirname, "./node_modules/react/jsx-dev-runtime.js"),
        },
        {
          find: /^@testing-library\/react$/,
          replacement: path.resolve(
            __dirname,
            "../../node_modules/@testing-library/react/dist/@testing-library/react.esm.js",
          ),
        },
        {
          find: /^react-native$/,
          replacement: path.resolve(__dirname, "./src/test/react-native-shim.ts"),
        },
        {
          find: /^@expo-google-fonts\/inter$/,
          replacement: path.resolve(__dirname, "./src/test/expo-google-fonts-inter-stub.ts"),
        },
        {
          find: /^@expo-google-fonts\/dm-sans$/,
          replacement: path.resolve(__dirname, "./src/test/expo-google-fonts-dm-sans-stub.ts"),
        },
        // react-native-reanimated eagerly evaluates react-native-worklets, whose
        // native bindings throw under jsdom ("Native part of Worklets doesn't
        // seem to be initialized"). Any screen importing it (AppSplashScreen,
        // OnboardingScreen) crashed at module-eval. Route it to the passthrough
        // stub so animated components render as plain RN primitives.
        // react-native-svg ships Flow and native views that jsdom can't run;
        // the stub renders each shape as an inert element.
        {
          find: /^react-native-svg$/,
          replacement: path.resolve(__dirname, "./src/test/react-native-svg-stub.tsx"),
        },
        {
          find: /^@sentry\/react-native$/,
          replacement: path.resolve(__dirname, "./src/test/shims/sentry-react-native.ts"),
        },
        {
          find: /^react-native-reanimated$/,
          replacement: path.resolve(__dirname, "./src/test/reanimated-stub.tsx"),
        },
        // react-native-gesture-handler ships untranspiled syntax vitest can't
        // parse, and its native recognizers don't run under jsdom anyway.
        // Stub Gesture/GestureDetector to inert passthroughs.
        {
          find: /^react-native-gesture-handler$/,
          replacement: path.resolve(__dirname, "./src/test/gesture-handler-stub.tsx"),
        },
        {
          // The swipeable row ships from a subpath the stub above does not
          // cover; this one renders the revealed actions inline.
          find: /^react-native-gesture-handler\/ReanimatedSwipeable$/,
          replacement: path.resolve(__dirname, "./src/test/reanimated-swipeable-stub.tsx"),
        },
        // react-native-keyboard-controller resolves its native module at import
        // time, so the root layout and every screen reading keyboard geometry
        // failed to collect. The stub reports a closed keyboard.
        {
          find: /^react-native-keyboard-controller$/,
          replacement: path.resolve(__dirname, "./src/test/shims/keyboard-controller.tsx"),
        },
        // Expo native modules eagerly import expo-modules-core + native bindings
        // that vitest can't resolve/run in jsdom. Shim them to test stubs (same
        // approach as the react-native shim above). expo-notifications is
        // type-only in src, so it needs no runtime shim.
        ...[
          "haptics",
          "constants",
          "device",
          "secure-store",
          "network",
          "font",
          "asset",
          "local-authentication",
          "web-browser",
        ].map((m) => ({
          find: new RegExp(`^expo-${m}$`),
          replacement: path.resolve(__dirname, `./src/test/shims/expo-${m}.ts`),
        })),
        // Catch-all: any other Expo package (expo-font, expo-asset, ...) pulled
        // transitively imports its native bridge from expo-modules-core. Stub it
        // so those packages load with native calls no-op'd.
        {
          find: /^expo-modules-core$/,
          replacement: path.resolve(__dirname, "./src/test/shims/expo-modules-core.ts"),
        },
        // @expo/vector-icons pulls expo-font -> expo-asset (native font loading);
        // shim the icons to a name-carrying stub. Covers the barrel import and
        // the per-family subpaths (@expo/vector-icons/Ionicons, etc.).
        {
          find: /^@expo\/vector-icons(\/.*)?$/,
          replacement: path.resolve(__dirname, "./src/test/shims/vector-icons.tsx"),
        },
        // The phones' own symbols are native views; the stub carries the name.
        {
          find: /^expo-symbols$/,
          replacement: path.resolve(__dirname, "./src/test/shims/expo-symbols.tsx"),
        },
        {
          find: /^@expo-google-fonts\/material-symbols\/.*$/,
          replacement: path.resolve(
            __dirname,
            "./src/test/expo-google-fonts-material-symbols-stub.ts",
          ),
        },
        // expo-linear-gradient's native color processing can't be parsed by
        // vitest; render a plain View stub instead.
        {
          find: /^expo-linear-gradient$/,
          replacement: path.resolve(__dirname, "./src/test/shims/expo-linear-gradient.tsx"),
        },
        // react-native-safe-area-context re-exports untranspiled react-native
        // Flow syntax, so any screen reaching it transitively failed to
        // collect. Zero insets under jsdom; tests needing real values still
        // vi.mock it directly.
        {
          find: /^react-native-safe-area-context$/,
          replacement: path.resolve(__dirname, "./src/test/shims/safe-area-context.tsx"),
        },
        // expo-router/react-navigation's hooks (useNavigation, useRoute,
        // usePreventRemoveContext) all throw outside a NavigationContainer, so
        // any screen using usePreventRemove would fail to render in every one
        // of its tests. The shim registers guards for real and exposes
        // `pressBack()`, so the guard stays testable rather than being silently
        // disabled by a no-op mock.
        {
          find: /^expo-router\/react-navigation$/,
          replacement: path.resolve(__dirname, "./src/test/shims/react-navigation-native.ts"),
        },
      ],
    },
    test: {
      environment: "jsdom",
      setupFiles: [path.resolve(__dirname, "./src/test/setup.ts")],
      server: { deps: { inline: [/@testing-library\/react/] } },
    },
  });
});
