// Test shim for @sentry/react-native, whose native module isn't there in jsdom.
import { vi } from "vitest";

export const init = vi.fn();
export const captureException = vi.fn();
export const setUser = vi.fn();
export const setTag = vi.fn();
