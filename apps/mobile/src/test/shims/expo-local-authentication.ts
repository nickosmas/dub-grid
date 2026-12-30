// Test shim for expo-local-authentication — no native biometric/passcode
// prompt in jsdom. Defaults to "unsupported" so AppLockProvider fails open
// rather than showing a lock screen tests can't dismiss.
export enum SecurityLevel {
  NONE = 0,
  SECRET = 1,
  BIOMETRIC_WEAK = 2,
  BIOMETRIC_STRONG = 3,
}
export async function getEnrolledLevelAsync(): Promise<SecurityLevel> {
  return SecurityLevel.NONE;
}
export async function authenticateAsync(): Promise<{ success: boolean }> {
  return { success: false };
}
