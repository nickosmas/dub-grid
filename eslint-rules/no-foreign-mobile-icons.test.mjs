import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import { noForeignMobileIcons } from "./no-foreign-mobile-icons.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module" },
});

tester.run("no-foreign-mobile-icons", noForeignMobileIcons, {
  valid: [
    'import { AppIcon } from "../../../shared/components/AppIcon";',
    'import { renderToImageAsync } from "expo-font";',
    // Only the view that draws a symbol is refused.
    'import { unstable_getMaterialSymbolSourceAsync } from "expo-symbols";',
  ],
  invalid: [
    ...[
      "@expo/vector-icons",
      "@expo/vector-icons/Ionicons",
      "@expo/vector-icons/MaterialIcons",
      "react-native-vector-icons/Feather",
      "lucide-react-native",
    ].map((source) => ({
      code: `import Icon from "${source}";`,
      errors: [{ messageId: "iconSet", data: { source } }],
    })),
    {
      code: 'import { SymbolView } from "expo-symbols";',
      errors: [{ messageId: "bareSymbol" }],
    },
  ],
});
