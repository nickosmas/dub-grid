"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { platformRoleCan } from "@dubgrid/authz";
import { getAvatarTypography } from "@dubgrid/design-tokens";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import { DubGridLogo } from "@/components/Logo";
import NotificationBell from "@/components/NotificationBell";
import ThemeToggleButton from "@/components/ThemeToggleButton";
import { fetchAccountIdentity } from "@/features/account/client";
import { teamAccessLabel } from "@/features/gridmaster/team";
import { useAvatarTone } from "@/hooks/useAvatarTone";
import { getAvatarInitials } from "@/lib/utils";
import { OpenSampleOrganization } from "./OpenSampleOrganization";
import { usePortal, type PortalPlace } from "./navigation";

function useAccountName(): string | null {
  const { user } = useAuth();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (!user) return;
    const cached = sessionStorage.getItem("dg_user_name");
    if (cached) {
      setName(cached);
      return;
    }
    let cancelled = false;
    const fallback = user.email?.split("@")[0] ?? null;
    fetchAccountIdentity()
      .then((identity) => {
        if (cancelled) return;
        const found = identity.displayName || fallback;
        setName(found);
        if (found) sessionStorage.setItem("dg_user_name", found);
      })
      .catch(() => {
        if (!cancelled) setName(fallback);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);
  return name;
}

export function PortalHeader({
  start,
  place,
  search,
  onSignOut,
}: {
  start: PortalPlace;
  place: PortalPlace;
  search?: ReactNode;
  onSignOut: () => void;
}) {
  const { access, currentUserId, go } = usePortal();
  const name = useAccountName();
  const tone = useAvatarTone(currentUserId ?? "");
  const [menuOpen, setMenuOpen] = useState(false);
  const [openingSample, setOpeningSample] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function close(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setMenuOpen(false);
      } else if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-[300] flex h-14 shrink-0 items-center gap-3 border-b border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] px-[var(--dg-page-gutter)]">
      <Button
        className="flex shrink-0 items-center gap-2.5 rounded-[var(--dg-radius-md)] text-[15px] font-bold text-[var(--dg-color-text-primary)]"
        aria-label="Gridmaster, go to your first page"
        onClick={() => go(start)}
      >
        <DubGridLogo size={28} />
        <span className={search ? "max-sm:hidden" : undefined}>Gridmaster</span>
      </Button>
      <div className="flex min-w-0 flex-1 justify-center">
        {search ? <div className="w-full max-w-[360px]">{search}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <ThemeToggleButton appearance="header" />
        <NotificationBell
          hidden={place.page === "alerts"}
          onViewAll={() => go({ page: "alerts" })}
          onOpenItem={(alertId) => go({ page: "alerts", alertId })}
        />
        <div ref={menuRef} className="relative">
          <Button
            className="flex min-h-11 items-center gap-2 rounded-[var(--dg-radius-md)] px-1.5 text-left hover:bg-[var(--dg-color-bg-secondary)]"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`Account menu for ${name ?? "your account"}`}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span
              className="flex size-7 shrink-0 items-center justify-center rounded-full"
              style={{
                ...getAvatarTypography(28),
                background: tone.background,
                color: tone.textColor,
              }}
            >
              {getAvatarInitials(name, "GM")}
            </span>
            <span className="max-w-[200px] max-md:hidden">
              <span className="block truncate text-[13px] font-semibold leading-tight text-[var(--dg-color-text-primary)]">
                {name ?? "Gridmaster"}
              </span>
              <span className="block text-[12px] leading-tight text-[var(--dg-color-text-muted)]">
                {teamAccessLabel(access)}
              </span>
            </span>
          </Button>
          {menuOpen ? (
            <div className="dg-menu absolute right-0 top-[calc(100%+6px)] z-[200]" role="menu">
              <Button
                className="dg-menu-item"
                role="menuitem"
                onClick={() => {
                  window.location.href = "/profile";
                }}
              >
                Profile
              </Button>
              {platformRoleCan(access, "sample.use") ? (
                <Button
                  className="dg-menu-item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setOpeningSample(true);
                  }}
                >
                  Sample organization
                </Button>
              ) : null}
              <div className="dg-menu-divider" />
              <Button
                className="dg-menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onSignOut();
                }}
              >
                Sign out
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      {openingSample ? <OpenSampleOrganization onClose={() => setOpeningSample(false)} /> : null}
    </header>
  );
}
