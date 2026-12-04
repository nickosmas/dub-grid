"use client";

import { useContext } from "react";
import { AuthContext } from "@/lib/auth-context";

/** The signed-in user's id, or null outside the auth provider. */
export function useViewerUserId(): string | null {
  return useContext(AuthContext)?.user?.id ?? null;
}
