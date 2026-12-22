// Test shim for expo-symbols, whose views are native. The stub carries the
// symbol's name, so a test can tell which one is drawn.
import * as React from "react";
import { View } from "react-native";

export function SymbolView({ name }: { name: string }) {
  return React.createElement(View, {
    ...({ "data-symbol-name": name } as Record<string, unknown>),
  });
}

export const unstable_getMaterialSymbolSourceAsync = (): Promise<null> => Promise.resolve(null);
