import { useState, type ReactNode } from "react";
import { platformRoleCan, type PlatformAccess, type PlatformTeamRole } from "@dubgrid/authz";
import { PortalNavigationProvider, type PortalPlace } from "./navigation";

/** Draws a portal page as one role sees it. The page is redrawn when a tab changes its place. */
export function TestPortal({
  role = "owner",
  start,
  userId = "viewer",
  go = () => {},
  back = () => {},
  children,
}: {
  role?: PlatformTeamRole | PlatformAccess;
  start: PortalPlace;
  userId?: string;
  go?: (place: PortalPlace) => void;
  back?: () => void;
  children: (place: PortalPlace) => ReactNode;
}) {
  const access = typeof role === "string" ? [role] : role;
  const [place, setPlace] = useState(start);
  return (
    <PortalNavigationProvider
      value={{
        access,
        currentUserId: userId,
        can: (permission) => platformRoleCan(access, permission),
        go,
        back,
        switchTo: setPlace,
      }}
    >
      {children(place)}
    </PortalNavigationProvider>
  );
}
