"use client";

import { use, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePermissions } from "@/hooks";
import { getPendingPath } from "@/lib/top-progress";
import { clearScheduleArrivals, loadScheduleArrival } from "./_lib/schedule-arrival";

/**
 * Holds a move to Schedule until its grid is ready, so the page before stays on
 * screen instead of an empty one. It waits only inside a navigation, where React
 * keeps that page up; suspending anywhere else would blank the whole app.
 */
export function ScheduleArrival({
  initialDate,
  isDay,
  children,
}: {
  initialDate: string | null;
  isDay: boolean;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const { orgId, canEditShifts, isLoading } = usePermissions();
  const [arrival] = useState(() =>
    isLoading || getPendingPath() !== "/schedule"
      ? null
      : loadScheduleArrival(queryClient, { orgId, canEditShifts, initialDate, isDay }),
  );
  if (arrival) use(arrival);

  useEffect(() => clearScheduleArrivals(queryClient), [queryClient]);

  return children;
}
