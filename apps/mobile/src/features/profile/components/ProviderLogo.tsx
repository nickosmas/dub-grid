import Ionicons from "@expo/vector-icons/Ionicons";

const LOGOS = ["logo-apple", "logo-google", "logo-microsoft"] as const;

export type ProviderLogoName = (typeof LOGOS)[number];

export function isProviderLogo(name: string): name is ProviderLogoName {
  return (LOGOS as readonly string[]).includes(name);
}

/** A calendar provider's own logo, the one thing `AppIcon` doesn't draw: it is a brand, not an icon. */
export function ProviderLogo(props: { name: ProviderLogoName; color: string; size: number }) {
  return <Ionicons {...props} />;
}
