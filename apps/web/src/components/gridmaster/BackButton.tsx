import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/Button";

/** The way back to a portal list, above the page it opened. */
export function BackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button
      onClick={onClick}
      className="inline-flex cursor-pointer items-center gap-1.5 self-start border-none bg-transparent px-0 py-1 text-[length:var(--dg-fs-label)] text-[var(--dg-color-text-muted)] transition-colors hover:text-[var(--dg-color-text-primary)]"
    >
      <ChevronLeft size={14} aria-hidden />
      {children}
    </Button>
  );
}
