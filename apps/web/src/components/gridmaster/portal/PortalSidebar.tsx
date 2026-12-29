"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Building2,
  CreditCard,
  Headset,
  House,
  Mail,
  Megaphone,
  Menu as MenuIcon,
  MonitorSmartphone,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Search,
  ShieldCheck,
  ToggleRight,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { platformRoleCan } from "@dubgrid/authz";
import { getAvatarTypography } from "@dubgrid/design-tokens";
import { useAuth } from "@/components/AuthProvider";
import { Button } from "@/components/Button";
import { DubGridLogo } from "@/components/Logo";
import NotificationBell from "@/components/NotificationBell";
import ThemeToggleButton from "@/components/ThemeToggleButton";
import { Hint } from "@/components/ui/hint";
import { hint } from "@/components/ui/hint.types";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { fetchAccountIdentity } from "@/features/account/client";
import { portalAreaGroups, type PortalArea } from "@/features/gridmaster/portal-areas";
import { teamAccessLabel } from "@/features/gridmaster/team";
import { useAvatarTone } from "@/hooks/useAvatarTone";
import { cn, getAvatarInitials } from "@/lib/utils";
import { OpenSampleOrganization } from "./OpenSampleOrganization";
import { usePortal, type PortalPlace } from "./navigation";

const AREA_ICONS: Record<PortalArea, LucideIcon> = {
  home: House,
  organizations: Building2,
  people: Users,
  billing: CreditCard,
  emails: Mail,
  messages: Megaphone,
  activity: ScrollText,
  sessions: MonitorSmartphone,
  access: Headset,
  compliance: ShieldCheck,
  platform: ToggleRight,
  team: UserCog,
};

const iconButton =
  "flex size-9 shrink-0 items-center justify-center rounded-[var(--dg-radius-md)] text-[var(--dg-color-text-muted)] hover:bg-[var(--dg-color-bg-secondary)]";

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

/** The label only a folded menu needs, since its icons stand alone. */
function FoldedHint({
  folded,
  label,
  children,
}: {
  folded: boolean;
  label: string;
  children: React.ReactElement;
}) {
  return folded ? (
    <Hint content={hint(label)} side="right">
      {children}
    </Hint>
  ) : (
    children
  );
}

function MenuItems({
  area,
  folded,
  onGo,
}: {
  area: PortalArea | null;
  folded: boolean;
  onGo: (place: PortalPlace) => void;
}) {
  const { access } = usePortal();
  const groups = portalAreaGroups(access);
  // Headings only help once a menu is long; most roles have three or four pages.
  const headed = groups.length > 1 && groups.flatMap((group) => group.areas).length > 6;
  return (
    <nav
      id="gridmaster-menu"
      aria-label="Gridmaster"
      className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2"
    >
      {groups.map((group, index) => (
        <div key={group.label ?? "home"} className="flex flex-col gap-0.5">
          {headed && group.label ? (
            folded ? (
              <div className="mx-2 my-2 border-t border-[var(--dg-color-border)]" />
            ) : (
              <h2 className="m-0 px-2.5 pt-4 pb-1 text-[12px] font-medium text-[var(--dg-color-text-subtle)]">
                {group.label}
              </h2>
            )
          ) : null}
          {group.areas.map((item) => {
            const Icon = AREA_ICONS[item.value];
            const current = item.value === area;
            return (
              <FoldedHint key={`${index}-${item.value}`} folded={folded} label={item.label}>
                <Button
                  aria-current={current ? "page" : undefined}
                  aria-label={folded ? item.label : undefined}
                  className={cn(
                    "flex min-h-9 w-full items-center gap-2.5 rounded-[var(--dg-radius-md)] px-2.5 text-left text-[14px] font-medium max-md:min-h-11",
                    folded && "justify-center px-0",
                    current
                      ? "bg-[var(--dg-color-nav-active-bg)] text-[var(--dg-type-attention-primary-color)]"
                      : "text-[var(--dg-color-text-secondary)] hover:bg-[var(--dg-color-bg-secondary)]",
                  )}
                  onClick={() => onGo({ page: item.value })}
                >
                  <Icon size={17} aria-hidden className="shrink-0" />
                  {folded ? null : <span className="min-w-0 truncate">{item.label}</span>}
                </Button>
              </FoldedHint>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function AccountMenu({ folded, onSignOut }: { folded: boolean; onSignOut: () => void }) {
  const { access, currentUserId } = usePortal();
  const name = useAccountName();
  const tone = useAvatarTone(currentUserId ?? "");
  const [open, setOpen] = useState(false);
  const [openingSample, setOpeningSample] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setOpen(false);
      } else if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative min-w-0">
      <Button
        className={cn(
          "flex min-h-11 w-full items-center gap-2.5 rounded-[var(--dg-radius-md)] px-1.5 text-left hover:bg-[var(--dg-color-bg-secondary)]",
          folded && "justify-center px-0",
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name ?? "your account"}`}
        onClick={() => setOpen((current) => !current)}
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
        {folded ? null : (
          <span className="min-w-0">
            <span className="block truncate text-[13px] leading-tight font-semibold text-[var(--dg-color-text-primary)]">
              {name ?? "Gridmaster"}
            </span>
            <span className="block text-[12px] leading-tight text-[var(--dg-color-text-muted)]">
              {teamAccessLabel(access)}
            </span>
          </span>
        )}
      </Button>
      {open ? (
        <div className="dg-menu absolute bottom-[calc(100%+6px)] left-0 z-[200]" role="menu">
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
                setOpen(false);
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
              setOpen(false);
              onSignOut();
            }}
          >
            Sign out
          </Button>
        </div>
      ) : null}
      {openingSample ? <OpenSampleOrganization onClose={() => setOpeningSample(false)} /> : null}
    </div>
  );
}

function Brand({ folded, onGo }: { folded: boolean; onGo: (place: PortalPlace) => void }) {
  return (
    <Button
      className="flex min-w-0 items-center gap-2 rounded-[var(--dg-radius-md)] text-[15px] font-bold text-[var(--dg-color-text-primary)]"
      aria-label="Gridmaster, go to Home"
      onClick={() => onGo({ page: "home" })}
    >
      <DubGridLogo size={24} />
      {folded ? null : <span>Gridmaster</span>}
    </Button>
  );
}

function Alerts({ place, opens }: { place: PortalPlace; opens: "above" | "below" }) {
  const { go } = usePortal();
  return (
    <NotificationBell
      opens={opens}
      hidden={place.page === "alerts"}
      onViewAll={() => go({ page: "alerts" })}
      onOpenItem={(alertId) => go({ page: "alerts", alertId })}
    />
  );
}

/** The menu down the left side. It folds to its icons, and the browser remembers which. */
export function PortalSidebar({
  place,
  area,
  folded,
  onFold,
  search,
  onSignOut,
}: {
  place: PortalPlace;
  area: PortalArea | null;
  folded: boolean;
  onFold: (folded: boolean) => void;
  /** The search field, for the roles that look customers up. */
  search?: ReactNode;
  onSignOut: () => void;
}) {
  const { go } = usePortal();
  const searchRef = useRef<HTMLDivElement>(null);
  const [focusSearch, setFocusSearch] = useState(false);
  useEffect(() => {
    if (folded || !focusSearch) return;
    searchRef.current?.querySelector("input")?.focus();
    setFocusSearch(false);
  }, [folded, focusSearch]);

  const foldLabel = folded ? "Expand menu" : "Collapse menu";
  const FoldIcon = folded ? PanelLeftOpen : PanelLeftClose;
  return (
    <div
      data-folded={folded || undefined}
      className={cn(
        "relative z-[300] flex h-full shrink-0 flex-col border-r border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] transition-[width] duration-200 ease-[var(--dg-ease-out)] motion-reduce:transition-none",
        folded ? "w-[60px]" : "w-[216px]",
      )}
    >
      <div
        className={cn(
          "flex shrink-0 items-center gap-1 px-3 pt-3 pb-1",
          folded ? "flex-col px-0" : "justify-between pr-2",
        )}
      >
        <Brand folded={folded} onGo={go} />
        <Hint content={hint(foldLabel)} side="right">
          <Button
            className={iconButton}
            aria-label={foldLabel}
            aria-expanded={!folded}
            aria-controls="gridmaster-menu"
            onClick={() => onFold(!folded)}
          >
            <FoldIcon size={17} aria-hidden />
          </Button>
        </Hint>
      </div>
      {search ? (
        <div className={cn("shrink-0 px-2 pt-1", folded && "flex justify-center")}>
          {folded ? (
            <Hint content={hint("Search")} side="right">
              <Button
                className={iconButton}
                aria-label="Search"
                onClick={() => {
                  setFocusSearch(true);
                  onFold(false);
                }}
              >
                <Search size={17} aria-hidden />
              </Button>
            </Hint>
          ) : (
            <div ref={searchRef}>{search}</div>
          )}
        </div>
      ) : null}
      <MenuItems area={area} folded={folded} onGo={go} />
      <div className="shrink-0 border-t border-[var(--dg-color-border-light)] p-2">
        <div className={cn("flex items-center gap-1", folded && "flex-col")}>
          <Alerts place={place} opens="above" />
          <ThemeToggleButton appearance="header" />
        </div>
        <AccountMenu folded={folded} onSignOut={onSignOut} />
      </div>
    </div>
  );
}

/** The same menu on a phone, behind a button in a bar across the top. */
export function PortalTopBar({
  place,
  area,
  search,
  onSignOut,
}: {
  place: PortalPlace;
  area: PortalArea | null;
  search?: ReactNode;
  onSignOut: () => void;
}) {
  const { go } = usePortal();
  const [open, setOpen] = useState(false);
  const leave = (next: PortalPlace) => {
    setOpen(false);
    go(next);
  };
  return (
    <header className="sticky top-0 z-[300] flex h-14 shrink-0 items-center gap-2 border-b border-[var(--dg-color-border)] bg-[var(--dg-color-surface)] px-[var(--dg-page-gutter)]">
      <Button
        className={cn(iconButton, "-ml-2 size-11")}
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <MenuIcon size={20} aria-hidden />
      </Button>
      <div className="min-w-0 flex-1">{search ?? <Brand folded={false} onGo={go} />}</div>
      <Alerts place={place} opens="below" />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[280px] gap-0 bg-[var(--dg-color-surface)] p-0">
          <SheetTitle className="flex h-14 shrink-0 items-center px-4 text-[15px]">
            Gridmaster
          </SheetTitle>
          <MenuItems area={area} folded={false} onGo={leave} />
          <div className="shrink-0 border-t border-[var(--dg-color-border-light)] p-2">
            <ThemeToggleButton appearance="header" />
            <AccountMenu folded={false} onSignOut={onSignOut} />
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
