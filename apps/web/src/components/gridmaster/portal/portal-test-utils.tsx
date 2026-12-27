import { useState, type ReactNode } from "react";
import { platformRoleCan, type PlatformTeamRole } from "@dubgrid/authz";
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
  role?: PlatformTeamRole;
  start: PortalPlace;
  userId?: string;
  go?: (place: PortalPlace) => void;
  back?: () => void;
  children: (place: PortalPlace) => ReactNode;
}) {
  const [place, setPlace] = useState(start);
  return (
    <PortalNavigationProvider
      value={{
        role,
        currentUserId: userId,
        can: (permission) => platformRoleCan(role, permission),
        go,
        back,
        switchTo: setPlace,
      }}
    >
      {children(place)}
    </PortalNavigationProvider>
  );
}
