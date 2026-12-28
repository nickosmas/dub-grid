"use client";

import type { ReactNode } from "react";
import { DubGridLogo } from "@/components/Logo";
import { TeamHostContext } from "./team-host";

/** The form on the left and the mark on the right, which a narrow window drops. */
function TeamAuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="dg-auth-split">
      <div className="dg-auth-split__main">
        <div className="dg-auth-split__brand">
          <DubGridLogo size={28} />
          <span>Gridmaster</span>
        </div>
        {children}
      </div>
      <div className="dg-auth-split__panel" aria-hidden="true">
        <DubGridLogo size={360} tone="onBrand" />
      </div>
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
