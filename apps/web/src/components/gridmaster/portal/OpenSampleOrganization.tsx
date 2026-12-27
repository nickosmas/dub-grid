"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import ConfirmDialog from "@/components/ConfirmDialog";
import { keepMissingLessons } from "@/features/guides/guide-store";
import { formatClientErrorMessage } from "@/lib/client-facing";
import { SANDBOX_OPEN_ELSEWHERE_CODE } from "@/lib/sandbox-cookie";

/**
 * Opens the team member's sample organization in the real app, making it the
 * first time. Asks first only when one is open somewhere else.
 */
export function OpenSampleOrganization({ onClose }: { onClose: () => void }) {
  const [openElsewhere, setOpenElsewhere] = useState(false);
  const [isOpening, setIsOpening] = useState(true);

  async function open(replaceExisting: boolean) {
    setIsOpening(true);
    try {
      const response = await fetch("/api/test-sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "enter", sample: true, replaceExisting }),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (response.status === 409 && body?.code === SANDBOX_OPEN_ELSEWHERE_CODE) {
        setOpenElsewhere(true);
        setIsOpening(false);
        return;
      }
      if (response.ok) {
        keepMissingLessons(body?.missingLessons);
        window.location.assign("/schedule");
        return;
      }
      toast.error(
        formatClientErrorMessage(
          body?.error,
          "We couldn't open the sample organization. Try again.",
        ),
      );
    } catch {
      toast.error("We couldn't reach the server. Try again in a moment.");
    }
    onClose();
  }

  const hasStarted = useRef(false);
  const openOnce = useEffectEvent(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    void open(false);
  });
  useEffect(() => openOnce(), []);

  if (openElsewhere && !isOpening) {
    return (
      <ConfirmDialog
        title="Open the sample organization here instead?"
        message="It's open in another window or device. Opening it here closes it there and discards those changes."
        confirmLabel="Open here instead"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={() => open(true)}
        onCancel={onClose}
      />
    );
  }
  return (
    <BrandLoadingScreen
      animation="climb"
      revealAfterMs={0}
      label="Opening the sample organization"
    />
  );
}
