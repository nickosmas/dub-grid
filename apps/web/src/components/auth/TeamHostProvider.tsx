"use client";

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { DubGridLogo } from "@/components/Logo";
import { nextTeamBackdrop, TEAM_BACKDROP_COOKIE, type TeamBackdrop } from "./team-backdrop";
import { TeamHostContext } from "./team-host";

const BackdropContext = createContext<TeamBackdrop>("network");

/** One card under the team's name, over that visit's background. */
function TeamAuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="dg-auth-team" data-backdrop={useContext(BackdropContext)}>
      <div className="dg-auth-team__brand">
        <DubGridLogo size={32} />
        <span>Gridmaster</span>
      </div>
      {children}
    </div>
  );
}

/** Moving from one of these to another is signing in or out. */
function stageOf(pathname: string | null): "out" | "in" | "entry" {
  if (pathname?.startsWith("/goodbye")) return "out";
  return pathname?.startsWith("/gridmaster") ? "in" : "entry";
}

export function TeamHostProvider({
  value,
  backdrop = "network",
  children,
}: {
  value: boolean;
  /** Chosen on the server, so a refresh paints the right one at once. */
  backdrop?: TeamBackdrop;
  children: ReactNode;
}) {
  const stage = stageOf(usePathname());
  const [shown, setShown] = useState({ stage, backdrop });

  useLayoutEffect(() => {
    if (shown.stage !== stage) setShown({ stage, backdrop: nextTeamBackdrop(shown.backdrop) });
  }, [stage, shown]);

  useEffect(() => {
    if (!value) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${TEAM_BACKDROP_COOKIE}=${shown.backdrop}; path=/; SameSite=Lax${secure}`;
  }, [value, shown.backdrop]);

  return (
    <TeamHostContext.Provider value={value ? TeamAuthShell : null}>
      <BackdropContext.Provider value={shown.backdrop}>{children}</BackdropContext.Provider>
    </TeamHostContext.Provider>
  );
}
