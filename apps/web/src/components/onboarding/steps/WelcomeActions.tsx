"use client";

import { useEffect } from "react";
import { Button } from "@/components/Button";
import { ButtonLoading } from "@/components/ButtonSpinner";
import { preloadPictures } from "@/features/guides/GuidePictures";
import { openGuideList } from "@/features/guides/guide-store";
import { guidesFor } from "@/features/guides/guides";
import { MOBILE, useMediaQuery, usePermissions } from "@/hooks";
import { useFinishOnboarding } from "./useFinishOnboarding";

/** The end of the welcome: straight to the Dashboard, or Learn DubGrid for who has guides to take. */
export function WelcomeActions({ onComplete }: { onComplete: () => Promise<void> }) {
  const { finish, finishing } = useFinishOnboarding(onComplete, "/dashboard");
  const isPhone = useMediaQuery(MOBILE);
  const canLearn =
    guidesFor({
      ...usePermissions(),
      canOpenDashboard: true,
      canOpenReports: false,
      canOpenSettings: false,
      canOpenSandbox: false,
      isInSandbox: false,
      isPhone,
      hiddenLessons: [],
    }).length > 0;
  useEffect(() => {
    if (canLearn) preloadPictures();
  }, [canLearn]);

  return (
    <div className={canLearn ? "dg-onb-nav dg-onb-nav--pair" : "dg-onb-nav dg-onb-nav--end"}>
      <Button
        onClick={() => finish()}
        disabled={finishing}
        type="button"
        className={canLearn ? "dg-btn dg-btn-secondary" : "dg-btn dg-btn-primary"}
      >
        <ButtonLoading loading={finishing}>Go to Dashboard</ButtonLoading>
      </Button>
      {canLearn && (
        <Button
          onClick={() => finish(openGuideList)}
          disabled={finishing}
          type="button"
          className="dg-btn dg-btn-primary"
        >
          Learn DubGrid
        </Button>
      )}
    </div>
  );
}
