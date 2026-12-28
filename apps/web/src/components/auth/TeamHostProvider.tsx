"use client";

import type { ReactNode } from "react";
import { DubGridLogo } from "@/components/Logo";
import { TeamHostContext } from "./team-host";

/** One card under the team's name, on the console's own background. */
function TeamAuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="dg-auth-team">
      <div className="dg-auth-team__brand">
        <DubGridLogo size={32} />
        <span>Gridmaster</span>
      </div>
      {children}
    </div>
  );
}

export function TeamHostProvider({ value, children }: { value: boolean; children: ReactNode }) {
  return (
    <TeamHostContext.Provider value={value ? TeamAuthShell : null}>
      {children}
    </TeamHostContext.Provider>
  );
}
