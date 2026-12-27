import path from "node:path";

import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const HERE = import.meta.dirname;
const MOBILE = path.resolve(HERE, "../../../apps/mobile");
const TEST = path.join(MOBILE, "src/test");
const here = (file) => path.join(HERE, file);
const test = (file) => path.join(TEST, file);
const shim = (file) => path.join(TEST, "shims", file);

const NATIVE_MODULES =
  /^(expo-router.*|expo-status-bar|expo-glass-effect|expo-linear-gradient|expo-symbols|@expo\/ui.*|@supabase\/.*|react-native-screens.*|react-native\/.*|expo-blur|expo-notifications|expo-image)$/;
const TEST_SHIMS = [
  "asset",
  "constants",
  "device",
  "font",
  "haptics",
  "local-authentication",
  "network",
  "secure-store",
  "web-browser",
];

const alias = [
  [/^react-native$/, here("react-native.js")],
  [/^react-native-web$/, path.join(MOBILE, "node_modules/react-native-web/dist/index.js")],
  [/^react-native-svg$/, here("svg.jsx")],
  [/^react-native-reanimated$/, here("reanimated.js")],
  [/^react-native-gesture-handler$/, test("gesture-handler-stub.tsx")],
  [/^react-native-gesture-handler\/ReanimatedSwipeable$/, test("reanimated-swipeable-stub.tsx")],
  [/^react-native-keyboard-controller$/, shim("keyboard-controller.tsx")],
  [/^react-native-safe-area-context$/, here("safe-area-context.jsx")],
  [/^expo-modules-core$/, here("expo-modules-core.js")],
  [/^@expo-google-fonts\/inter$/, test("expo-google-fonts-inter-stub.ts")],
  [/^@expo-google-fonts\/dm-sans$/, test("expo-google-fonts-dm-sans-stub.ts")],
  [/^@expo-google-fonts\/material-symbols.*/, test("expo-google-fonts-material-symbols-stub.ts")],
  [NATIVE_MODULES, here("native-stand-ins.jsx")],
  ...TEST_SHIMS.map((name) => [new RegExp(`^expo-${name}$`), shim(`expo-${name}.ts`)]),
].map(([find, replacement]) => ({ find, replacement }));

const resolveFromMobile = {
  name: "resolve-from-mobile",
  enforce: "pre",
  async resolveId(id, importer) {
    // Metro picks the .native file; the browser would take the web fallback.
    if (id === "./SheetBarAction" && /BottomSheetModal\.native/.test(importer ?? "")) {
      return path.join(MOBILE, "src/shared/components/SheetBarAction.native.tsx");
    }
    if (/\/RevealSheet$/.test(id)) return here("reveal-sheet.jsx");
    if (/\/SegmentedSwitch$/.test(id)) return here("segmented-switch.jsx");
    if (/\/DropdownPicker$/.test(id)) return here("dropdown-picker.jsx");
    if (/\/inline-view-offset$/.test(id)) return here("inline-view-offset.js");
    if (/useBootstrap$|useAccessToken$/.test(id)) return here("native-stand-ins.jsx");
    // This folder has no node_modules of its own, so it borrows the app's.
    if (importer?.startsWith(HERE) && /^[@a-z]/.test(id)) {
      return this.resolve(id, path.join(MOBILE, "package.json"), { skipSelf: true });
    }
    return undefined;
  },
};

/** Serves the phones' page and returns its address with a way to stop it. */
export async function servePhones(cacheDirectory) {
  const server = await createServer({
    configFile: false,
    root: HERE,
    cacheDir: path.join(cacheDirectory, "vite"),
    logLevel: "error",
    server: { host: "127.0.0.1", fs: { strict: false }, watch: null, hmr: false },
    define: {
      __DEV__: "false",
      "process.env.NODE_ENV": '"development"',
      // Placeholders: every answer is already in the page, so nothing is ever asked.
      "process.env": JSON.stringify({
        EXPO_PUBLIC_API_BASE_URL: "https://landing.example.com",
        EXPO_PUBLIC_SUPABASE_URL: "https://landing.example.com",
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_landing",
      }),
      global: "globalThis",
    },
    plugins: [resolveFromMobile, react()],
    resolve: { dedupe: ["react", "react-dom"], alias },
    optimizeDeps: {
      include: ["react", "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime"],
      esbuildOptions: { loader: { ".js": "jsx" } },
    },
  });
  await server.listen();
  return { url: server.resolvedUrls.local[0], close: () => server.close() };
}
