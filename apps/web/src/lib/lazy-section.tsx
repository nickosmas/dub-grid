"use client";

import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { useSkeletonGate } from "@/hooks/useSkeletonGate";

/**
 * Loads a section's code when it is first shown. Unlike `next/dynamic`, it
 * doesn't suspend: React keeps a revealed Suspense fallback up for about 300 ms,
 * so a section whose code arrives in 40 ms would still flash its placeholder.
 * The placeholder shows only when the code takes noticeably long.
 */
export function lazySection<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  Placeholder: () => ReactNode,
): ComponentType<Props> {
  let loaded: ComponentType<Props> | null = null;

  return function LazySection(props: Props) {
    const [Section, setSection] = useState<ComponentType<Props> | null>(() => loaded);
    const [failure, setFailure] = useState<{ error: unknown } | null>(null);
    const showPlaceholder = useSkeletonGate(Section === null);

    useEffect(() => {
      if (Section) return;
      let current = true;
      load().then(
        (module) => {
          loaded = module.default;
          if (current) setSection(() => module.default);
        },
        (error: unknown) => {
          if (current) setFailure({ error });
        },
      );
      return () => {
        current = false;
      };
    }, [Section]);

    if (failure) throw failure.error;
    if (showPlaceholder) return <Placeholder />;
    return Section ? (
      <div className="dg-content-arrive">
        <Section {...props} />
      </div>
    ) : null;
  };
}
