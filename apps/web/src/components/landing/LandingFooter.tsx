"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { SERVICE_STATUS_URL } from "@dubgrid/domain";
import { Button } from "@/components/Button";
import { openConsentPreferences } from "@/components/CookieConsent";
import { DubGridLogo } from "@/components/Logo";
import { buildSubdomainHost, parseHost } from "@/lib/subdomain";
import { withThemeParam } from "@/lib/theme-preference";

/** `year` comes from the server: near New Year the visitor's clock can disagree with it. */
export function LandingFooter({ year }: { year: number }) {
  const [gridmasterLoginHref, setGridmasterLoginHref] = useState("/login");
  const { theme } = useTheme();

  useEffect(() => {
    // The Gridmaster host is a separate origin with its own localStorage, so
    // the link hands the theme over like every other deliberate origin hop.
    setGridmasterLoginHref(
      withThemeParam(
        `${window.location.protocol}//${buildSubdomainHost("gridmaster", parseHost(window.location.host))}/login`,
        theme,
      ),
    );
  }, [theme]);

  return (
    <footer className="landing-inner landing-footer">
      <a href={gridmasterLoginHref} className="landing-footer-brand">
        <DubGridLogo size={20} color="var(--dg-color-text-label)" />
        <span>&copy; {year} DubGrid</span>
      </a>
      <div className="landing-footer-links">
        <Link href="/privacy" className="landing-footer-link">
          Privacy Policy
        </Link>
        <Link href="/terms" className="landing-footer-link">
          Terms of Service
        </Link>
        <a
          href={SERVICE_STATUS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="landing-footer-link"
        >
          Status
        </a>
        <Button type="button" onClick={openConsentPreferences} className="landing-footer-link">
          Cookie preferences
        </Button>
      </div>
    </footer>
  );
}
