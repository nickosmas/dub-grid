"use client";

import { useMemo } from "react";
import { Smartphone } from "lucide-react";
import { clientEnv } from "@/lib/env";
import { encodeQr } from "@/lib/qr-code";
import OnboardingCard from "./OnboardingCard";

const QUIET_ZONE = 2;

function QrCode({ value, label }: { value: string; label: string }) {
  const matrix = useMemo(() => encodeQr(value), [value]);
  if (!matrix) return null;
  const size = matrix.length + QUIET_ZONE * 2;
  const path = matrix
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z` : "")),
    )
    .join("");
  return (
    <svg
      className="dg-onb-qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}

/**
 * Points staff to the phone app, where their alerts go. Renders nothing until
 * the app's link is configured, which waits on the app being in the stores.
 */
export default function GetTheAppCard() {
  const url = clientEnv?.NEXT_PUBLIC_MOBILE_APP_URL;
  if (!url || !encodeQr(url)) return null;
  return (
    <OnboardingCard
      icon={<Smartphone size={20} />}
      title="Get the app"
      desc="Scan with your phone's camera. Alerts about your shifts go to the app, and you stay signed in there."
      aside={<QrCode value={url} label="QR code for the DubGrid app" />}
    />
  );
}
