/**
 * "(You)" after the signed-in person's own name in a list or table: plain
 * text, never a badge, and never truncated, so it stays when the name does.
 */
export function YouLabel({ className = "" }: { className?: string }) {
  return (
    <span
      className={`shrink-0 whitespace-nowrap font-medium text-[var(--dg-color-text-secondary)] ${className}`.trim()}
    >
      (You)
    </span>
  );
}
