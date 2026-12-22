/**
 * Every icon in the mobile app is the phone's own, named by meaning through
 * `AppIcon` and its map in `app-icons.ts` (owner, 2026-12-22). This refuses the
 * icon sets it replaced, and a symbol drawn past it, in the files it is applied
 * to; only `AppIcon` and the calendar providers' logos are left out.
 */
const ICON_PACKAGE = /^(@expo\/vector-icons|react-native-vector-icons|lucide-react-native)(\/|$)/;

export const noForeignMobileIcons = {
  meta: {
    type: "problem",
    docs: {
      description: "Draw every mobile icon with AppIcon",
    },
    schema: [],
    messages: {
      iconSet:
        "\"{{source}}\" is not the phone's own icon set. Use <AppIcon name>, adding the meaning to app-icons.ts if it isn't there.",
      bareSymbol:
        "SymbolView draws past AppIcon's sizes and starts blank on Android. Use <AppIcon name> instead.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const source = node.source.value;
        if (ICON_PACKAGE.test(source)) {
          context.report({ node, messageId: "iconSet", data: { source } });
          return;
        }
        if (source !== "expo-symbols") return;
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportSpecifier" && specifier.imported.name === "SymbolView") {
            context.report({ node: specifier, messageId: "bareSymbol" });
          }
        }
      },
    };
  },
};
