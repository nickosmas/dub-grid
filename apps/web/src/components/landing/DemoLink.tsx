"use client";

import Link from "next/link";
import { useState, type ComponentPropsWithoutRef } from "react";

/**
 * Get a demo, whose form loads once someone reaches for it: by pointer, touch or
 * keyboard. Fetched with the page, its 50 KB ran while the page was still settling.
 */
export function DemoLink(props: Omit<ComponentPropsWithoutRef<typeof Link>, "href" | "prefetch">) {
  const [isLikely, setIsLikely] = useState(false);
  const expect = () => setIsLikely(true);
  return (
    <Link
      {...props}
      href="/request-demo"
      prefetch={isLikely ? null : false}
      onPointerEnter={expect}
      onFocus={expect}
      onTouchStart={expect}
    />
  );
}
