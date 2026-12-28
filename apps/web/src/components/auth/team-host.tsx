"use client";

import { createContext, useContext, type ComponentType, type ReactNode } from "react";

export type TeamShell = ComponentType<{ children: ReactNode }>;

/**
 * The frame the DubGrid team's own address draws its sign-in pages in, or null
 * anywhere else. Passed down rather than imported, so public pages that share
 * these cards never load it.
 */
export const TeamHostContext = createContext<TeamShell | null>(null);

export const useTeamShell = () => useContext(TeamHostContext);

/** Whether this request came to the team's address, known on the server so the first paint is right. */
export const useTeamHost = () => useTeamShell() !== null;
