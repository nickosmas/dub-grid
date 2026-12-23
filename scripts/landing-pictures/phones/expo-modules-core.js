export * from "../../../apps/mobile/src/test/shims/expo-modules-core.ts";
export const uuid = { v4: () => "00000000-0000-4000-8000-000000000000" };
export class LegacyEventEmitter {
  addListener() {
    return { remove() {} };
  }
  removeAllListeners() {}
  emit() {}
}
